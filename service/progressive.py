"""边下边播：下载线程把密文块写进 ProgressiveStream，这里增量解密成 faststart MP4，
媒体管线再把解密后的字节通过 stdin 管道喂给 ffmpeg 生成 HLS（首段出来即可播放）。

限制：仅支持 moov 在 mdat 之前（faststart）的源；否则抛 ProgressiveUnsupported，
由上层回退到原来的「整集下载」路径。
"""
from __future__ import annotations

import struct
import threading
from pathlib import Path

from Crypto.Cipher import AES
from Crypto.Util import Counter as CTRCounter

from vendor import mp4_samples, decrypt


class ProgressiveError(RuntimeError):
    pass


class ProgressiveUnsupported(ProgressiveError):
    pass


class ProgressiveStream:
    def __init__(self):
        self.cond = threading.Condition()
        self._buf = bytearray()
        self._raw = None
        self._raw_path = None
        self._keys = []
        self._encrypted = False
        self._ranges = None
        self._next_range = 0
        self._frontier = 0
        self._written = 0
        self._key = None
        self._key_bytes = None
        self._video_total = 0
        self._video_ok = 0
        self._ready = False
        self._failed = None
        self._done = False
        self._closed = False
        self._started = False
        self._source_done = False
        self._consumed = threading.Event()

    # ---- 状态查询（供媒体线程用） ----
    @property
    def ready(self):
        return self._ready

    @property
    def failed(self):
        return self._failed

    @property
    def error(self):
        return self._failed

    @property
    def raw_path(self):
        return self._raw_path

    @property
    def closed(self):
        return self._closed

    @property
    def started(self):
        return self._started

    @property
    def done(self):
        return self._done

    # ---- provider / 下载线程调用 ----
    def begin(self, keys, raw_path, encrypted):
        with self.cond:
            if self._started:
                raise ProgressiveError("stream already started")
            self._started = True
            self._raw_path = Path(raw_path)
            self._keys = list(keys or [])
            self._encrypted = bool(encrypted)
            self._raw = self._raw_path.open("wb")

    def feed(self, chunk):
        with self.cond:
            if self._closed:
                raise ProgressiveError("progressive stream closed")
            if self._failed is not None:
                raise self._failed
            self._buf.extend(chunk)
            try:
                self._process()
            except Exception as error:  # noqa: BLE001
                self._failed = error
                self.cond.notify_all()
                raise
            self.cond.notify_all()

    def finish(self):
        with self.cond:
            if self._failed is not None:
                raise self._failed
            if not self._started:
                raise ProgressiveError("download finished before progressive stream started")
            try:
                if self._encrypted:
                    self._finish_encrypted()
                else:
                    self._finish_plain()
                self._done = True
            except Exception as error:  # noqa: BLE001
                self._failed = error
                raise
            finally:
                if self._raw is not None:
                    try:
                        self._raw.flush()
                        self._raw.close()
                    finally:
                        self._raw = None
                self.cond.notify_all()

    def fail(self, error):
        with self.cond:
            if self._failed is None:
                self._failed = error
                self.cond.notify_all()

    def mark_source_done(self):
        with self.cond:
            self._source_done = True
            self.cond.notify_all()

    def close(self):
        with self.cond:
            self._closed = True
            self._consumed.set()
            self.cond.notify_all()
            if self._raw is not None:
                try:
                    self._raw.close()
                except Exception:  # noqa: BLE001
                    pass
                self._raw = None

    # ---- 媒体线程读完/吃完之后通知取源线程可以安全落盘改名 ----
    def mark_consumed(self):
        self._consumed.set()

    def wait_consumed(self, timeout=None):
        return self._consumed.wait(timeout)

    # ---- 媒体线程调用 ----
    def wait_start(self):
        """等到出现首段可喂的明文、失败，或者取源线程已结束。"""
        with self.cond:
            while not self._ready and self._failed is None and not self._source_done and not self._closed:
                self.cond.wait(timeout=.1)
            if self._ready:
                return "ready"
            if self._failed is not None:
                return "failed"
            if self._closed:
                return "closed"
            return "source_done"

    def chunks(self):
        """按顺序产出解密后的明文块；阻塞等待下载，出错抛异常，关闭时结束。"""
        offset = 0
        while True:
            with self.cond:
                while True:
                    if offset < self._frontier:
                        data = bytes(self._buf[offset:self._frontier])
                        offset = self._frontier
                        break
                    if self._failed is not None:
                        raise self._failed
                    if self._closed or self._done or (self._source_done and not self._started):
                        return
                    self.cond.wait(timeout=.1)
            yield data

    # ---- 内部 ----
    def _make_ready(self):
        if not self._ready and self._key is not None:
            self._ready = True

    def _write_plain(self):
        if self._raw is None:
            return
        if self._frontier > self._written:
            self._raw.write(self._buf[self._written:self._frontier])
            self._written = self._frontier

    def _process(self):
        if not self._encrypted:
            self._process_plain()
            return
        if self._ranges is None:
            if not self._parse_encrypted():
                return
        if self._key is None:
            if not self._choose_key():
                return
        self._advance()
        if self._next_range > 0:
            self._make_ready()
        self._write_plain()

    def _process_plain(self):
        if not self._ready:
            self._scan_plain()
        self._frontier = len(self._buf)
        self._write_plain()

    def _scan_plain(self):
        n = len(self._buf)
        o = 0
        while o + 8 <= n:
            size = struct.unpack_from(">I", self._buf, o)[0]
            hs = 8
            kind = bytes(self._buf[o + 4:o + 8])
            if size == 1:
                if o + 16 > n:
                    return
                size = struct.unpack_from(">Q", self._buf, o + 8)[0]
                hs = 16
            elif size == 0:
                size = n - o
            if size < hs:
                raise ProgressiveUnsupported("invalid MP4 box size")
            if kind == b"mdat":
                raise ProgressiveUnsupported("source is not faststart (mdat before moov)")
            if kind == b"moov":
                if o + size > n:
                    return
                self._ready = True
                return
            if o + size > n:
                return
            o += size

    def _parse_encrypted(self):
        n = len(self._buf)
        o = 0
        moov = None
        while o + 8 <= n:
            size = struct.unpack_from(">I", self._buf, o)[0]
            hs = 8
            kind = bytes(self._buf[o + 4:o + 8])
            if size == 1:
                if o + 16 > n:
                    return False
                size = struct.unpack_from(">Q", self._buf, o + 8)[0]
                hs = 16
            elif size == 0:
                size = n - o
            if size < hs:
                raise ProgressiveUnsupported("invalid MP4 box size")
            if kind == b"mdat":
                raise ProgressiveUnsupported("encrypted source is not faststart (mdat before moov)")
            if kind == b"moov":
                if o + size > n:
                    return False
                moov = (o + hs, o + size)
                break
            if o + size > n:
                return False
            o += size
        if moov is None:
            return False
        tracks = []
        for kind, to, ts, ths in mp4_samples._ib(self._buf, *moov):
            if kind != b"trak":
                continue
            h = mp4_samples._find(self._buf, [b"mdia", b"hdlr"], to + ths, to + ts)
            if not h:
                continue
            handler = bytes(self._buf[h[0] + 8:h[0] + 12])
            if handler not in (b"vide", b"soun"):
                continue
            iv8 = decrypt._trak_senc_iv8(self._buf, to, to + ts)
            if not iv8:
                continue
            sizes, offs = mp4_samples.parse_track_samples(self._buf, handler)
            if not sizes:
                continue
            tracks.append({"handler": handler, "iv8": iv8, "sizes": sizes, "offs": offs})
        ranges = []
        for track in tracks:
            biv = int(track["iv8"], 16)
            for idx, (co, sz) in enumerate(zip(track["offs"], track["sizes"])):
                ranges.append((co, co + sz, track["handler"], biv, idx))
        ranges.sort(key=lambda row: row[0])
        if not ranges:
            raise ProgressiveUnsupported("encrypted source has no decryptable samples")
        previous_end = 0
        for co, end, _handler, _biv, _idx in ranges:
            if co < previous_end:
                raise ProgressiveUnsupported("overlapping MP4 sample ranges")
            previous_end = end
        self._ivs = []
        for track in tracks:
            if track["iv8"] not in self._ivs:
                self._ivs.append(track["iv8"])
        self._ranges = ranges
        self._frontier = ranges[0][0]
        self._written = 0
        return True

    def _choose_key(self):
        video = [row for row in self._ranges if row[2] == b"vide"]
        if len(video) < 2:
            return False
        needed = video[1][1]
        if len(self._buf) < needed:
            return False
        co0, end0 = video[0][0], video[0][1]
        size0 = end0 - co0
        if size0 < 16:
            return False
        blk0 = bytes(self._buf[co0:co0 + 16])
        # 视频轨自己的 IV 优先，再试其它轨道的 IV（与旧的 verify_key_iv 行为一致）。
        ivs = [video[0][3]] + [int(ivh, 16) for ivh in self._ivs if int(ivh, 16) != video[0][3]]
        for kh in self._keys:
            try:
                key_bytes = bytes.fromhex(kh)
            except ValueError:
                continue
            if len(key_bytes) != 16:
                continue
            for biv in ivs:
                pt0 = AES.new(key_bytes, AES.MODE_CTR,
                              counter=CTRCounter.new(128, initial_value=biv << 64)).decrypt(blk0)
                length = struct.unpack(">I", pt0[:4])[0]
                if not 0 < length < size0:
                    continue
                ok = 0
                for idx in (0, 1):
                    co, end = video[idx][0], video[idx][1]
                    if end > len(self._buf):
                        break
                    iv = (biv + idx) << 64
                    pt = AES.new(key_bytes, AES.MODE_CTR,
                                 counter=CTRCounter.new(128, initial_value=iv)).decrypt(
                                     bytes(self._buf[co:end]))
                    if mp4_samples._nal_ok(pt, end - co):
                        ok += 1
                    else:
                        break
                if ok >= 2:
                    self._key = kh
                    self._key_bytes = key_bytes
                    return True
        # 两个视频样本已到齐但没有一组 key/iv 通过：直接失败，交给上层回退。
        raise ProgressiveError("no candidate key decrypts the video samples")

    def _advance(self):
        while self._next_range < len(self._ranges):
            co, end, handler, biv, idx = self._ranges[self._next_range]
            if co > self._frontier and co <= len(self._buf):
                self._frontier = co
            if end > len(self._buf):
                break
            iv = (biv + idx) << 64
            pt = AES.new(self._key_bytes, AES.MODE_CTR,
                         counter=CTRCounter.new(128, initial_value=iv)).decrypt(
                             bytes(self._buf[co:end]))
            self._buf[co:end] = pt
            if handler == b"vide":
                self._video_total += 1
                if mp4_samples._nal_ok(pt, end - co):
                    self._video_ok += 1
            self._frontier = end
            self._next_range += 1

    def _finish_plain(self):
        if not self._ready:
            raise ProgressiveUnsupported("plain source has no faststart moov")
        self._frontier = len(self._buf)
        self._write_plain()
        if self._written != len(self._buf):
            raise ProgressiveError("plain source was not fully written")

    def _finish_encrypted(self):
        if self._ranges is None:
            raise ProgressiveError("encrypted source has no complete moov")
        if self._key is None and not self._choose_key():
            raise ProgressiveError("encrypted source key could not be verified")
        self._advance()
        if self._next_range != len(self._ranges):
            raise ProgressiveError("encrypted source is incomplete")
        if self._video_total == 0 or self._video_ok != self._video_total:
            raise ProgressiveError("video samples failed NAL validation")
        if self._frontier < len(self._buf):
            self._frontier = len(self._buf)
        self._make_ready()
        self._write_plain()
        if self._written != len(self._buf):
            raise ProgressiveError("encrypted source was not fully written")

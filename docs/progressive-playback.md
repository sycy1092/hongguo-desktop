# 边下边播（渐进取源）

从 1.11.46 起，前台播放不再等整集源下载完才开始转码：

```
取源（v5 模型 → CDN URL）
  └─ 后台线程：顺序下载 → 每个 256KB 块写入 encrypted.partial 并交给 ProgressiveStream
       └─ moov 到齐（约 100KB）→ 解析 stsz/stsc/stco + senc IV → 前两个视频样本验 key
       └─ 按文件偏移顺序逐样本 AES-128-CTR 解密，写入 raw.partial
            └─ 明文按顺序经 stdin 管道喂给 ffmpeg（-i pipe:0）→ event HLS
                 └─ 首个分片生成（init.mp4 + seg000000.m4s）即 phase=ready，播放器开播
```

## 关键实现

- `service/progressive.py`：`ProgressiveStream`，维护密文缓冲、样本区间（视频+音频，按偏移排序）、逐样本解密、已验证明文前沿 `_frontier`、就绪/失败/结束状态。首段可喂时置 `ready`。
- `service/source_download.py`：`download(..., sink=...)` 走顺序 `_progressive` 路径，每读到一块就 `sink.feed(chunk)`；渐进路径不做双路 Range 拆分（顺序性优先）。
- `service/provider.py`：`source(..., progressive=...)`。旧路径完整保留；渐进路径下载成功后 `progressive.finish()`，等媒体线程读完（`wait_consumed`）再把 `raw.partial` 改名为最终 `source-cache/<vid>_<quality>.mp4`（避免 Windows 上 PyAV 打开时改名报 PermissionError）。渐进路径失败/不支持时媒体层自动回退整集下载。
- `service/media.py`：前台任务在后台线程运行 `provider.source`，本线程等待 `ProgressiveStream.wait_start()`；ready 后用 `av.open` 读正在增长的 raw 文件拿时长/编码（moov 在开头），把 ffmpeg 命令的 `-i <raw>` 换成 `-i pipe:0`，由 feeder 线程把 `chunks()` 写入 stdin。缓存/预取仍走原来的整集路径。

## 约束

- 仅支持 **faststart MP4**（`moov` 在 `mdat` 之前）。旧版缓存源均为 faststart；若遇到 mdat 在前的源，`ProgressiveUnsupported` → 回退整集路径。
- 拖动到尚未下载/解密的位置仍要等待；能播到的位置 = 已解密前沿。
- 下载中途失败时：若尚未 ready 自动回退整集下载重试；已开播后失败则由上层报错（不会把截断结果标记完成）。
- 预取仍保留（只下整集源、不占转码位）：边下边播只让当前集更早开播，下一集秒开仍靠预取。

## 实测（1.11.45 测试构建 + 1.11.46 修复后）

- 独立原型：加密源 4,065,556 字节，0.25s/256KB 模拟下载；首段 HLS 在 0.28s 生成（此时仅下到 262,144 字节），全部 26 段完整；渐进解密输出与整集 `decrypt_av` 输出 SHA-256 完全一致（视频 NAL 1736/1736 合法）。
- 应用内（v5 真实取源）：ep7 `progressive ready 3.3s`、首个 HLS 就绪 4.4s、`complete` 22.97s（整集源下载完成 22.7s）；ep8 `progressive ready 6.5s`、首个 HLS 就绪 9.6s、`complete` 27.67s。对比旧管线要等完整下载（约 20s+）才 ready。
- 已缓存集重放命中旧缓存，0.3s `complete`。

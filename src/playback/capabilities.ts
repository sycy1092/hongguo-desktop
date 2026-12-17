/** HEVC 直通判断：能力探测 + 失败记忆。
 *
 * 只信能力探测会被骗（有些机器探测说支持、实际解码失败），所以：
 *  - 探测必须通过；
 *  - 本版本里如果已经解码失败过（记在 localStorage），就直接走兼容转码；
 *  - 首帧真的解出来后会记一笔“已验证”，之后一直直通。
 * 失败记录带客户端版本号和写入时间：升级后会重新试探；同一版本里记录
 * 也最多生效 6 小时——显卡驱动 / HEVC 扩展更新后硬件解码可能恢复，不能让它
 * 因为一次偶发超时就永远走慢速转码。
 */
const BROKEN = 'hevc-broken-version';
const BROKEN_TTL_MS = 6 * 60 * 60 * 1000;
let cached: Promise<boolean> | undefined;

import { APP_VERSION } from '../../shared/meta';

function currentBuild(): string {
  // 客户端版本号：升级后要重新试探一次 HEVC，所以记录必须跟版本绑定。
  return String(APP_VERSION || 'unknown');
}

function brokenForCurrentBuild(): boolean {
  try {
    const value = typeof localStorage === 'undefined' ? null : localStorage.getItem(BROKEN);
    if (!value) return false;
    const [build, stamp] = value.split('|');
    if (build !== currentBuild()) return false;
    const at = Number(stamp);
    return Number.isFinite(at) && Date.now() - at < BROKEN_TTL_MS;
  } catch {
    return false;
  }
}

/** 首帧成功且确实是 HEVC 时调用。 */
export function markHevcVerified(): void {
  try { localStorage.removeItem(BROKEN); } catch { /* ignore */ }
  cached = Promise.resolve(true);
}

/** 解码失败：本版本内暂不尝试 HEVC（6 小时后自动重新试探）。 */
export function markHevcBroken(version?: string): void {
  try { localStorage.setItem(BROKEN, `${version ?? currentBuild()}|${Date.now()}`); } catch { /* ignore */ }
  // 不把能力探测结果缓存成 false：失败记录过期后要能自动恢复。
}

export function hardwareHevc(): Promise<boolean> {
  if (brokenForCurrentBuild()) return Promise.resolve(false);
  if (typeof navigator === 'undefined' || typeof MediaSource === 'undefined' || !navigator.mediaCapabilities) return Promise.resolve(false);
  return cached ??= (async () => {
    const contentType = 'video/mp4; codecs="hvc1.1.6.L123.B0"';
    try {
      if (!MediaSource.isTypeSupported(contentType)) return false;
      const info = await navigator.mediaCapabilities.decodingInfo({ type: 'media-source', video: {
        contentType, width: 1920, height: 1080, bitrate: 8000000, framerate: 30,
      } });
      return info.supported && info.smooth && info.powerEfficient;
    } catch { return false; }
  })();
}

/** 兼容旧调用点。 */
export function confirmHevcDecoded(): void {
  markHevcVerified();
}

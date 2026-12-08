/** HEVC 直通判断：能力探测 + 失败记忆。
 *
 * 只信能力探测会被骗（有些机器探测说支持、实际解码失败），所以：
 *  - 探测必须通过；
 *  - 本版本里如果已经解码失败过（记在 localStorage），就直接走兼容转码；
 *  - 首帧真的解出来后会记一笔“已验证”，之后一直直通。
 * 记录都带客户端版本号，升级后会重新试探一次。
 */
const BROKEN = 'hevc-broken-version';
let cached: Promise<boolean> | undefined;

import { APP_VERSION } from '../../shared/meta';

function currentBuild(): string {
  // 客户端版本号：升级后要重新试探一次 HEVC，所以记录必须跟版本绑定。
  return String(APP_VERSION || 'unknown');
}

function brokenForCurrentBuild(): boolean {
  try {
    const value = typeof localStorage === 'undefined' ? null : localStorage.getItem(BROKEN);
    return !!value && value === currentBuild();
  } catch {
    return false;
  }
}

/** 首帧成功且确实是 HEVC 时调用。 */
export function markHevcVerified(): void {
  try { localStorage.removeItem(BROKEN); } catch { /* ignore */ }
  cached = Promise.resolve(true);
}

/** 解码失败：本版本内不再尝试 HEVC。 */
export function markHevcBroken(version?: string): void {
  try { localStorage.setItem(BROKEN, version ?? currentBuild()); } catch { /* ignore */ }
  cached = Promise.resolve(false);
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

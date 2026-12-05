/** 播放器只播放“已经确认能解”的编码。
 *
 * 这台机器（以及不少 Windows 机器）的 MediaCapabilities 会报告 HEVC 支持且流畅，
 * 实际解码却首帧超时，于是每集先卡 12 秒再回退。既然能力探测不可信，默认就走
 * H.264 兼容切片；只有明确验证过 HEVC 的机器（localStorage 里记录了已验证）才直通。
 */
const VERIFIED = 'hevc-verified-version';
let cached: Promise<boolean> | undefined;

function verifiedForCurrentBuild(): boolean {
  try {
    const value = typeof localStorage === 'undefined' ? null : localStorage.getItem(VERIFIED);
    if (!value) return false;
    const build = String((globalThis as { hongguoVersion?: string }).hongguoVersion ?? 'unknown');
    return value === build;
  } catch {
    return false;
  }
}

export function markHevcVerified(version?: string): void {
  try {
    localStorage.setItem(VERIFIED, version ?? String((globalThis as { hongguoVersion?: string }).hongguoVersion ?? 'unknown'));
  } catch { /* 存储不可用时只在本次运行内生效 */ }
}

/** HEVC 解码在实际播放中失败：撤掉已验证标记，回到 H.264。 */
export function markHevcBroken(): void {
  try { localStorage.removeItem(VERIFIED); } catch { /* ignore */ }
  cached = Promise.resolve(false);
}

/** Only machines that actually decoded HEVC before this build may use passthrough. */
export function hardwareHevc(): Promise<boolean> {
  if (!verifiedForCurrentBuild()) return Promise.resolve(false);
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

/** 首帧成功且确实是 HEVC 时调用，下次启动才允许直通。 */
export function confirmHevcDecoded(): void {
  markHevcVerified();
}

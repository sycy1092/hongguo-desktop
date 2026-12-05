let cached: Promise<boolean> | undefined;

// 解码失败过一次就记住：能力探测说支持、实际播不了的情况（缺 HEVC 扩展等）在这里很常见。
// 记的是版本号，客户端升级后会重新探测一次。
const BROKEN = 'hevc-broken-version';

function rememberedBroken(): boolean {
  try {
    const version = typeof localStorage === 'undefined' ? '' : localStorage.getItem(BROKEN);
    if (!version) return false;
    return version === String((globalThis as { hongguoVersion?: string }).hongguoVersion ?? version);
  } catch {
    return false;
  }
}

export function markHevcBroken(version?: string): void {
  try {
    localStorage.setItem(BROKEN, version ?? String((globalThis as { hongguoVersion?: string }).hongguoVersion ?? 'unknown'));
  } catch { /* 存储不可用时只在本次运行内生效 */ }
  cached = Promise.resolve(false);
}

/** HEVC passthrough is used only when this renderer reports smooth, power-efficient decoding. */
export function hardwareHevc(): Promise<boolean> {
  if (rememberedBroken()) return Promise.resolve(false);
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

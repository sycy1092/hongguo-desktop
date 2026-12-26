import type { UpdateInfo } from '../shared/contracts';

/** First check waits a little so startup stays quiet; later checks are low-frequency. */
export const FIRST_CHECK_MIN_MS = 30_000;
export const FIRST_CHECK_MAX_MS = 60_000;
export const REGULAR_CHECK_MS = 6 * 60 * 60_000;
export const AFTER_FOUND_CHECK_MS = 12 * 60 * 60_000;
/** Plain network failures back off: 15m → 30m → 1h → 2h → 4h → 6h. */
export const RETRY_DELAYS_MS = [15, 30, 60, 120, 240, 360].map(minutes => minutes * 60_000);

export interface UpdateSchedulerOptions {
  check: () => Promise<UpdateInfo>;
  notify: (info: UpdateInfo) => void;
  /** Highest version already announced, persisted by the caller across restarts. */
  lastNotifiedVersion?: string;
  remember?: (version: string) => void;
  random?: () => number;
}

/**
 * Background release checks only: it never downloads or installs anything.
 * The manual "检查更新" button stays as-is and is not throttled by this class.
 */
export class UpdateScheduler {
  private timer: ReturnType<typeof setTimeout> | null = null;
  private stopped = false;
  private failures = 0;
  private lastNotified: string;

  constructor(private readonly options: UpdateSchedulerOptions) {
    this.lastNotified = options.lastNotifiedVersion || '';
  }

  start() {
    if (this.stopped || this.timer) return;
    const random = this.options.random || Math.random;
    const span = Math.max(0, FIRST_CHECK_MAX_MS - FIRST_CHECK_MIN_MS);
    this.schedule(FIRST_CHECK_MIN_MS + Math.floor(random() * (span + 1)));
  }

  stop() {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  private schedule(delay: number) {
    if (this.stopped) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.tick();
    }, delay);
    // Never keep the Electron event loop alive just for an update check.
    (this.timer as { unref?: () => void }).unref?.();
  }

  private async tick() {
    if (this.stopped) return;
    let next: number;
    try {
      const info = await this.options.check();
      this.failures = 0;
      if (info.available) {
        if (info.version !== this.lastNotified) {
          this.lastNotified = info.version;
          this.options.remember?.(info.version);
          this.options.notify(info);
        }
        next = AFTER_FOUND_CHECK_MS;
      } else {
        next = REGULAR_CHECK_MS;
      }
    } catch {
      next = RETRY_DELAYS_MS[Math.min(this.failures, RETRY_DELAYS_MS.length - 1)];
      this.failures += 1;
    }
    if (!this.stopped) this.schedule(next);
  }
}

import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  AFTER_FOUND_CHECK_MS, FIRST_CHECK_MIN_MS, REGULAR_CHECK_MS, RETRY_DELAYS_MS, UpdateScheduler,
} from './update-scheduler';

const info = (version: string, available = true) => ({ available, version, notes: '', url: '', sha256: '' });

afterEach(() => { vi.useRealTimers(); });

describe('UpdateScheduler', () => {
  it('waits 30–60 秒首次检查，每个新版本只提示一次，发现新版后改 12 小时复查', async () => {
    vi.useFakeTimers();
    const check = vi.fn()
      .mockResolvedValueOnce(info('1.11.37'))
      .mockResolvedValueOnce(info('1.11.37'))
      .mockResolvedValueOnce(info('1.11.38'));
    const notify = vi.fn();
    const remember = vi.fn();
    const scheduler = new UpdateScheduler({ check, notify, remember, random: () => 0 });
    scheduler.start();
    try {
      await vi.advanceTimersByTimeAsync(FIRST_CHECK_MIN_MS - 1);
      expect(check).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      expect(check).toHaveBeenCalledTimes(1);
      expect(notify).toHaveBeenCalledTimes(1);
      expect(notify.mock.calls[0][0].version).toBe('1.11.37');
      expect(remember).toHaveBeenCalledWith('1.11.37');

      await vi.advanceTimersByTimeAsync(AFTER_FOUND_CHECK_MS - 1);
      expect(check).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(1);
      expect(check).toHaveBeenCalledTimes(2);
      expect(notify).toHaveBeenCalledTimes(1); // same version again: no second toast

      await vi.advanceTimersByTimeAsync(AFTER_FOUND_CHECK_MS);
      expect(check).toHaveBeenCalledTimes(3);
      expect(notify).toHaveBeenCalledTimes(2);
      expect(notify.mock.calls[1][0].version).toBe('1.11.38');
    } finally {
      scheduler.stop();
    }
  });

  it('已提示过的版本在重启后不再提示；没有新版本时按 6 小时复查', async () => {
    vi.useFakeTimers();
    const check = vi.fn().mockResolvedValue(info('1.11.37'));
    const notify = vi.fn();
    const scheduler = new UpdateScheduler({ check, notify, lastNotifiedVersion: '1.11.37', random: () => 0 });
    scheduler.start();
    try {
      await vi.advanceTimersByTimeAsync(FIRST_CHECK_MIN_MS);
      expect(notify).not.toHaveBeenCalled();
    } finally { scheduler.stop(); }

    const check2 = vi.fn().mockResolvedValue(info('1.11.38', false));
    const notify2 = vi.fn();
    const scheduler2 = new UpdateScheduler({ check: check2, notify: notify2, random: () => 0 });
    scheduler2.start();
    try {
      await vi.advanceTimersByTimeAsync(FIRST_CHECK_MIN_MS);
      expect(check2).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(REGULAR_CHECK_MS - 1);
      expect(check2).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(1);
      expect(check2).toHaveBeenCalledTimes(2);
    } finally { scheduler2.stop(); }
  });

  it('网络失败时指数退避，成功后恢复常规频率', async () => {
    vi.useFakeTimers();
    const check = vi.fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue(info('1.11.38', false));
    const scheduler = new UpdateScheduler({ check, notify: vi.fn(), random: () => 0 });
    scheduler.start();
    try {
      await vi.advanceTimersByTimeAsync(FIRST_CHECK_MIN_MS);
      expect(check).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(RETRY_DELAYS_MS[0]);
      expect(check).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(RETRY_DELAYS_MS[1] - 1);
      expect(check).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(1);
      expect(check).toHaveBeenCalledTimes(3);
      await vi.advanceTimersByTimeAsync(REGULAR_CHECK_MS);
      expect(check).toHaveBeenCalledTimes(4);
    } finally { scheduler.stop(); }
  });

  it('stop 之后不会再检查', async () => {
    vi.useFakeTimers();
    const check = vi.fn().mockResolvedValue(info('1.11.38', false));
    const scheduler = new UpdateScheduler({ check, notify: vi.fn(), random: () => 0 });
    scheduler.start();
    scheduler.stop();
    await vi.advanceTimersByTimeAsync(FIRST_CHECK_MIN_MS * 10);
    expect(check).not.toHaveBeenCalled();
  });
});

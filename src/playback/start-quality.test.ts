import { describe, expect, it } from 'vitest';
import { chooseStartQuality } from './start-quality';

describe('起播画质跟随设置', () => {
  it('设置是什么就用什么，不再自动降档', async () => {
    const seen: string[] = [];
    const bridge = {
      request: async (_path: string, options?: { body?: { quality?: string } }) => {
        seen.push(String(options?.body?.quality));
        return { ready: false };
      },
    };
    expect(await chooseStartQuality(bridge as never, '123', 5, 'auto')).toEqual({ quality: 'auto', cached: false });
    expect(await chooseStartQuality(bridge as never, '123', 5, '1080p')).toEqual({ quality: '1080p', cached: false });
    expect(seen).toEqual(['auto', '1080p']);
  });

  it('该档切片已在本地时标记为命中', async () => {
    const bridge = { request: async () => ({ ready: true }) };
    expect(await chooseStartQuality(bridge as never, '123', 5, '720p')).toEqual({ quality: '720p', cached: true });
  });

  it('probe 失败按未命中处理，档位仍是设置值', async () => {
    const bridge = { request: async () => { throw new Error('offline'); } };
    expect(await chooseStartQuality(bridge as never, '123', 5, '540p')).toEqual({ quality: '540p', cached: false });
  });
});

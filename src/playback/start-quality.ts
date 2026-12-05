/** 起播画质跟随用户设置。
 *
 * 详情页预加载、播放器切集、后台预取必须用同一个档位，否则同一集会被切成两份：
 * 一份预取、一份播放，用户切过去还是得等。规则很简单——设置是什么就用什么，
 * 不再自动降档；“要不要现切”只由本地是否已有该档切片决定。
 */
type Transport = {
  request<T>(path: string, options?: { method?: string; body?: unknown; timeout?: number }): Promise<T>;
};

import { hardwareHevc } from './capabilities';

export interface StartChoice {
  quality: string;
  /** true 表示这一档的切片已在本地（点开即播）；false 表示要现切一次。 */
  cached: boolean;
}

export async function chooseStartQuality(
  bridge: Transport,
  seriesId: string,
  episode: number,
  preferred: string,
): Promise<StartChoice> {
  // acceptHevc 的含义是“客户端能接受 HEVC 切片”，要和创建会话时保持一致。
  const acceptHevc = await hardwareHevc();
  const ready = await bridge
    .request<{ ready: boolean }>('/media/probe', {
      method: 'POST',
      body: { seriesId, episode, quality: preferred, acceptHevc },
      timeout: 4000,
    })
    .then(value => !!value?.ready)
    .catch(() => false);
  return { quality: preferred, cached: ready };
}

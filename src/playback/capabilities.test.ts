import {afterEach,expect,it,vi} from 'vitest';

const store = () => {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
    clear: () => data.clear(),
  };
};

afterEach(()=>{vi.unstubAllGlobals();vi.resetModules();});

const setup=(answer:unknown)=>{
  const decodingInfo=vi.fn().mockResolvedValue(answer);
  vi.stubGlobal('localStorage', store());
  vi.stubGlobal('navigator',{mediaCapabilities:{decodingInfo}});
  vi.stubGlobal('MediaSource',{isTypeSupported:()=>true});
  return decodingInfo;
};

it('没有实际解码验证记录时不直通 HEVC，即使能力探测说支持',async()=>{
  setup({supported:true,smooth:true,powerEfficient:true});
  const {hardwareHevc}=await import('./capabilities');
  expect(await hardwareHevc()).toBe(false);
});

it('验证过且能力满足时才直通，且同一渲染器只检测一次',async()=>{
  const detect=setup({supported:true,smooth:true,powerEfficient:true});
  const {hardwareHevc,markHevcVerified}=await import('./capabilities');
  markHevcVerified();
  expect(await Promise.all([hardwareHevc(),hardwareHevc()])).toEqual([true,true]);
  expect(detect).toHaveBeenCalledOnce();
});

it('解码失败会撤掉验证记录，回到兼容切片',async()=>{
  setup({supported:true,smooth:true,powerEfficient:true});
  const {hardwareHevc,markHevcVerified,markHevcBroken}=await import('./capabilities');
  markHevcVerified();
  expect(await hardwareHevc()).toBe(true);
  markHevcBroken();
  expect(await hardwareHevc()).toBe(false);
});

it('检测异常安全回退到兼容转码',async()=>{
  setup(null).mockRejectedValue(new Error('driver unavailable'));
  const {hardwareHevc,markHevcVerified}=await import('./capabilities');
  markHevcVerified();
  expect(await hardwareHevc()).toBe(false);
});

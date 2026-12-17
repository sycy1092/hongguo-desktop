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

it('能力满足就允许多尝试直通（探测不可信由失败记忆兜底）',async()=>{
  setup({supported:true,smooth:true,powerEfficient:true});
  const {hardwareHevc}=await import('./capabilities');
  expect(await hardwareHevc()).toBe(true);
});

it('能力不满足时不直通',async()=>{
  setup({supported:true,smooth:true,powerEfficient:false});
  const {hardwareHevc}=await import('./capabilities');
  expect(await hardwareHevc()).toBe(false);
});

it('同一渲染器只检测一次',async()=>{
  const detect=setup({supported:true,smooth:true,powerEfficient:true});
  const {hardwareHevc}=await import('./capabilities');
  expect(await Promise.all([hardwareHevc(),hardwareHevc()])).toEqual([true,true]);
  expect(detect).toHaveBeenCalledOnce();
});

it('解码失败后本版本内不再直通，首帧成功可恢复',async()=>{
  setup({supported:true,smooth:true,powerEfficient:true});
  const {hardwareHevc,markHevcBroken,markHevcVerified}=await import('./capabilities');
  markHevcBroken();
  expect(await hardwareHevc()).toBe(false);
  markHevcVerified();
  expect(await hardwareHevc()).toBe(true);
});

it('检测异常安全回退到兼容转码',async()=>{
  setup(null).mockRejectedValue(new Error('driver unavailable'));
  const {hardwareHevc}=await import('./capabilities');
  expect(await hardwareHevc()).toBe(false);
});

it('失败记录六小时后自动过期，重新尝试直通',async()=>{
  setup({supported:true,smooth:true,powerEfficient:true});
  const {hardwareHevc,markHevcBroken}=await import('./capabilities');
  markHevcBroken();
  expect(await hardwareHevc()).toBe(false);
  const realNow=Date.now;
  Date.now=()=>realNow()+7*60*60*1000;
  try{expect(await hardwareHevc()).toBe(true);}finally{Date.now=realNow;}
});

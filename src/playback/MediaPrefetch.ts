import type {MediaSession,NativeBridge} from '../../shared/contracts';
import type {PlaybackTarget} from './SeamlessSwitcher';
import {hardwareHevc} from './capabilities';
import {requestMedia,type MediaRequestTransport} from '../../shared/media-request';

type Target=Pick<PlaybackTarget,'seriesId'|'episode'|'quality'|'compatible'>;
type Entry={key:string;target:Target;cancelled:boolean;sessionId?:string;promise:Promise<void>};

const keyOf=(target:Target)=>`${target.seriesId}:${target.episode}:${target.quality}:${target.compatible?'compatible':'hevc'}`;
const wait=(milliseconds:number)=>new Promise<void>(resolve=>setTimeout(resolve,milliseconds));

/**
 * Fill the on-disk media cache without occupying either foreground decoder.
 * A session is held until the service reports `complete`; deleting that
 * session then releases only the reference, not the completed cache entry.
 */
export class MediaPrefetch {
  private entries=new Map<string,Entry>();
  constructor(private bridge:MediaRequestTransport,private capability=hardwareHevc){}

  private async release(entry:Entry){
    entry.cancelled=true;
    if(entry.sessionId){
      const id=entry.sessionId;entry.sessionId=undefined;
      await requestMedia(this.bridge,`/media/session/${id}`,{method:'DELETE'}).catch(()=>{});
    }
  }

  private async fill(entry:Entry){
    const target=entry.target;
    const acceptHevc=!target.compatible&&await this.capability();
    if(entry.cancelled)return;
    const session=await requestMedia<MediaSession>(this.bridge,'/media/session',{
      method:'POST',body:{seriesId:target.seriesId,episode:target.episode,quality:target.quality,start:0,prefetch:true,...(acceptHevc?{acceptHevc:true}:{})},
    });
    if(!session||typeof session.id!=='string'||!session.id)throw new Error('整集缓存任务创建失败');
    entry.sessionId=session.id;
    let state=session;
    const deadline=Date.now()+15*60*1000;
    while(!entry.cancelled&&state.phase!=='complete'){
      if(state.phase==='error')throw new Error(state.error||'整集缓存失败');
      if(state.phase==='cancelled')return;
      if(Date.now()>deadline)throw new Error('整集缓存超时');
      await wait(350);
      if(entry.cancelled)break;
      state=await requestMedia<MediaSession>(this.bridge,`/media/session/${session.id}`);
    }
    if(entry.cancelled)return;
    if(state.phase!=='complete')return;
    await this.release(entry);
  }

  private start(target:Target){
    const entry:Entry={key:keyOf(target),target:{...target},cancelled:false,promise:undefined as unknown as Promise<void>};
    entry.promise=this.fill(entry).catch(()=>{
      void this.release(entry);
      if(this.entries.get(entry.key)===entry)this.entries.delete(entry.key);
    }).finally(()=>{
      if(entry.cancelled&&entry.sessionId)void this.release(entry);
    });
    this.entries.set(entry.key,entry);
  }

  /** Keep warming the requested episodes; in-flight work is never cancelled by a window shift.
   *
   * 之前窗口一变就把没做完的预取删掉，用户连着切几集时，每一集都在转码中途被取消，
   * 结果一集都没缓存下来。现在只补新增的，已经开跑的就让它跑完；只有超出上限时才丢最旧的。
   */
  prepare(targets:Target[]){
    const wanted=new Map(targets.map(target=>[keyOf(target),target]));
    for(const [key,target] of wanted){if(!this.entries.has(key))this.start(target);}
    const cap=6;
    if(this.entries.size<=cap)return;
    for(const [key,entry] of this.entries){
      if(this.entries.size<=cap)break;
      if(!wanted.has(key)){this.entries.delete(key);void this.release(entry);}
    }
  }

  clear(){
    const entries=[...this.entries.values()];this.entries.clear();
    for(const entry of entries)void this.release(entry);
  }
}

const instances=new WeakMap<NativeBridge,MediaPrefetch>();
export function mediaPrefetch(bridge:NativeBridge){
  let value=instances.get(bridge);
  if(!value){value=new MediaPrefetch(bridge);instances.set(bridge,value);}
  return value;
}

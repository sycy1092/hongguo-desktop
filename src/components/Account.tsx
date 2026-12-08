import { CheckCircle2, Clock3, LogOut, QrCode, ShieldCheck, UserRound } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { Session } from '../../shared/contracts';
import { Failure, Loading, message } from './ui';
import QrLogin from './QrLogin';

export default function Account({ onLibrary, notify }: { onLibrary: () => Promise<void>; notify: (text: string) => void }) {
  const [session, setSession] = useState<Session | null>(null), [loading, setLoading] = useState(true), [error, setError] = useState('');
  const [logging, setLogging] = useState(false);
  const generation = useRef(0), mounted = useRef(true);
  const load = async () => {
    const id = ++generation.current; setLoading(true); setError('');
    try { const data = await window.hongguo.request<Session>('/account/session'); if (id === generation.current && mounted.current) setSession(data); }
    catch (e) { if (id === generation.current && mounted.current) setError(message(e)); }
    finally { if (id === generation.current && mounted.current) setLoading(false); }
  };
  useEffect(() => { mounted.current = true; void load(); return () => { mounted.current = false; generation.current++; }; }, []);
  const finishLogin = async (value: Session) => { setSession(value); notify('登录成功，正在同步观看记录与收藏'); await onLibrary(); };
  const logout = async () => {
    if (logging) return; setLogging(true); setError('');
    try { await window.hongguo.request('/account/logout', { method: 'POST' }); if (!mounted.current) return; await load(); await onLibrary(); notify('已退出账号'); }
    catch (e) { if (mounted.current) setError(message(e)); }
    finally { if (mounted.current) setLogging(false); }
  };

  return <div className="account-page"><div className="page-heading"><div><h1>我的账号</h1><p>让喜欢的故事，跟着你走。</p></div></div>
    {loading ? <Loading text="正在读取登录状态…" /> : !session && error ? <Failure text={error} retry={load} /> : <div className="account-layout"><section className="account-card">
      {session?.loggedIn ? <>
        <div className="account-avatar">{session.avatar ? <img src={session.avatar} alt="头像" /> : <UserRound size={36} />}</div>
        <span className="account-label"><CheckCircle2 size={14} />已登录红果账号</span><h2>{session.nickname || '红果用户'}</h2>
        <p className="account-phone">{session.mobile || (session.uid ? `UID ${session.uid}` : '')}</p><div className="account-divider" />
        <p className="account-description">观看历史和收藏会在电脑与手机间同步。你可以随时在本机继续观看。</p>
        <button className="btn secondary" onClick={logout} disabled={logging}><LogOut size={16} />{logging ? '正在退出…' : '退出登录'}</button>
      </> : <>
        <div className="account-avatar"><QrCode size={35} /></div><h2>登录红果账号</h2>
        <p className="account-description">用手机上的红果 App 扫码登录，同步你的追剧进度与收藏。</p>
        <QrLogin onConfirmed={value => { void finishLogin(value).catch(e => { if (mounted.current) setError(message(e)); }); }} />
      </>}
      {error && <p className="inline-error" role="alert">{error}</p>}
    </section><aside className="account-benefits"><span className="eyebrow">多端同步</span><h2>换个屏幕，<br />故事接着看。</h2><div><Clock3 size={24} /><section><h3>进度随行</h3><p>在电脑继续手机上未看完的那一集。</p></section></div><div><CheckCircle2 size={24} /><section><h3>喜欢的，都在一起</h3><p>登录后同步收藏，轻松找到正在追的剧。</p></section></div><div><ShieldCheck size={24} /><section><h3>本地记录随时可看</h3><p>没有网络时，也能查看本机保存的观看记录。</p></section></div></aside></div>}
  </div>;
}

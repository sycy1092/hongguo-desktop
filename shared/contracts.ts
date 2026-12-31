import type {MediaRequestResult} from './media-request';
export type Genre = 'short_play' | 'comic_series' | 'ai_series';
export interface Series { id: string; title: string; cover: string; intro: string; totalEpisodes: number; tags: string[]; actors: string[]; score?: string; }
export interface Episode { index: number; vid: string; title: string; duration?: number; }
export interface SeriesDetail { series: Series; episodes: Episode[]; }
export interface NextSeason { seriesId:string; status:'found'|'none'|'ambiguous'; season:number|null; nextSeason:number|null; next:Series|null; source:'official'|'title'|null; firstEpisode:number|null; }
export interface SeasonOverview {seriesId:string;status:'found'|'single'|'ambiguous';source:'official'|'title'|null;currentSeason:number|null;seasons:{season:number;series:Series;heat?:string;upcoming?:boolean}[];complete?:boolean;warning?:string;}
export interface HistoryItem { series: Series; episode: number; position: number; duration: number; watchedAt: number; uid: string; }
export interface Settings { theme: 'dark' | 'light' | 'system'; quality: string; rate: number; autoplay: boolean; volume: number; cacheGB: number; closeToTray: boolean; bossKey: string; danmaku?: import('./danmaku-settings').DanmakuPreferences; }
export interface Library { history: HistoryItem[]; favorites: Series[]; historyTotal?: number; }
export interface HistoryQuery { search?: string; period?: 'all' | 'today' | 'week' | 'month'; status?: 'all' | 'unfinished' | 'finished'; cursor?: string; limit?: number; }
export interface HistoryPage { items: HistoryItem[]; total: number; nextCursor: string | null; }
export interface Session { loggedIn: boolean; uid: string; nickname: string; avatar: string; mobile: string; }
export interface QrLoginState {id:string;status:'waiting'|'scanned'|'verifying'|'confirmed'|'expired'|'cancelled'|'failed';expiresAt:number;pollAfter:number;message:string;imageDataUrl?:string;session?:Session;error?:{code:string;message:string};}
export interface Comment { id: string; text: string; nickname: string; avatar: string; likes: number; time: string; }
export interface CommentsPage { items: Comment[]; total: number; cursor: string | number; hasMore: boolean; }
/** One series on the 上线日历 or in the account's own 预约 list. */
export interface ReservationItem {
  id: string;
  seriesId: string;
  reservationId: string;
  title: string;
  cover: string;
  intro: string;
  episodeCount: number;
  publishAt: number;
  note: string;
  reserveText: string;
  online: boolean;
  /** 'local' when the reservation was kept only in this client's own record. */
  source?: 'local' | 'remote';
}
export interface ReservationCalendar { today: string; date: string; dates: string[]; items: ReservationItem[]; hasMore: boolean; cursor: string; }
/** One reservation this account made; kept locally so launched ones stay visible. */
export interface ReservationHistoryEntry {
  id: string;
  itemId: string;
  seriesId: string;
  title: string;
  cover: string;
  episodeCount: number;
  publishAt: number;
  reservedAt: number;
  cancelledAt: number;
  /** Last state the account list reported, and when that was observed. */
  online: boolean;
  seenAt: number;
}
export interface ReservationList { upcoming: ReservationItem[]; online: ReservationItem[]; history: ReservationHistoryEntry[]; updatedAt: number; stale: boolean; warning?: string; }
export interface ReservationChange { synced: boolean; reserved: boolean; pending: boolean; message?: string; }
export interface DanmakuItem { id: string; text: string; time: number; }
export interface DanmakuPage { items: DanmakuItem[]; start: number; end: number; hasMore: boolean; seriesId: string; vid: string; source: 'mobile'; }
export interface MediaSession { id: string; url: string; phase: 'preparing' | 'ready' | 'complete' | 'error' | 'cancelled'; error?: string; cached?: boolean; quality?: string; duration?: number; delivery?: 'remux' | 'transcode'; videoCodec?: string; }
export interface CacheStatus { bytes: number; limit: number; entries: number; active: number; sources?: { bytes: number; files: number; limit: number }; }
export interface Health { ok: boolean; version: string; signer: boolean; error?: string; }
export interface PlaybackProgress { series: Series; episode: number; position: number; duration: number; expectedUid?: string; }
export interface UpdateInfo { available: boolean; version: string; notes: string; url: string; sha256: string; }
export interface UpdateTask { phase: string; downloaded: number; total: number; error?: string; }
export interface NativeBridge {
  mediaRequestResult<T>(path:string,options?:{method?:string;body?:unknown;timeout?:number}):Promise<MediaRequestResult<T>>;
  request<T>(path: string, options?: { method?: string; body?: unknown; timeout?: number }): Promise<T>;
  getSettings(): Promise<Settings>; saveSettings(value: Partial<Settings>): Promise<Settings>;
  /** 老板键录入期间暂时注销全局快捷键，避免按到旧组合时把窗口隐藏。 */
  setBossKeyCapture(active: boolean): Promise<boolean>;
  getLibrary(): Promise<Library>; saveProgress(value: PlaybackProgress): Promise<void>;
  getHistory(query?: HistoryQuery): Promise<HistoryPage>;
  toggleFavorite(series: Series, desired?: boolean): Promise<Library>; removeHistory(id: string): Promise<Library>;
  syncLibrary(options?:{background?:boolean}): Promise<{ library: Library; warnings: string[] }>;
  setOnline(online:boolean):Promise<void>;
  setLibraryView(active:boolean):Promise<void>;
  recordPlaybackDiagnostics(snapshot:PlaybackTraceSnapshot):Promise<void>;
  window(action: 'minimize' | 'maximize' | 'close' | 'quit' | 'fullscreen' | 'exitfullscreen' | 'pip' | 'exitpip'): Promise<void | boolean>;
  openExternal(url: string): Promise<void>; exportDiagnostics(): Promise<string>;
  checkUpdate(): Promise<UpdateInfo>; downloadUpdate(info: UpdateInfo): Promise<void>;
  onUpdate(callback: (task: UpdateTask) => void): () => void;
  onVisibility(callback: (visible: boolean) => void): () => void;
  onShutdown(callback: () => Promise<void>): () => void;
  onLibrary(callback: (library: Library) => void): () => void;
  onSettings(callback: (settings: Settings) => void): () => void;
  onSession(callback: (session: Session) => void): () => void;
}
declare global { interface Window { hongguo: NativeBridge; } }
import type {PlaybackTraceSnapshot} from './playback-diagnostics';

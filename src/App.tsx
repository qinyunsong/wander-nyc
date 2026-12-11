import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { DrawSettings, HistoryEntry, HistoryStatus, Minutes, Mode, Origin, Place } from './lib/types';
import { INTERESTS } from './lib/types';
import { loadPlaces, type PlacesFile } from './lib/data';
import { storage } from './lib/storage';
import { getPosition, type GeoState } from './lib/geolocation';
import { inServiceArea } from './lib/geo';
import { googleConfigured, loadGoogle, GoogleError } from './lib/google';
import { drawDestination, dispatchPool, type DrawResult } from './lib/picker';
import { COLUMBIA_DEMO_ORIGIN } from './lib/regions';
import { nyHour } from './lib/format';
import { Home } from './screens/Home';
import { Setup } from './screens/Setup';
import { Explore } from './screens/Explore';
import { Reveal } from './screens/Reveal';
import { Mine } from './screens/Mine';
import { Catalog } from './screens/Catalog';
import { Tools } from './screens/Tools';
import { About } from './screens/About';
import { NavBar } from './components/NavBar';

export type RouteName = 'home' | 'setup' | 'explore' | 'reveal' | 'mine' | 'catalog' | 'tools' | 'about';
const ROUTES: RouteName[] = ['home', 'setup', 'explore', 'reveal', 'mine', 'catalog', 'tools', 'about'];

export type GoogleState = { status: 'nokey' | 'idle' | 'loading' | 'ready' | 'error'; message?: string };

export interface Session {
  mode: Mode;
  useGoogle: boolean;        // true = Google 真实路线；false = 示意演示
  place: Place;
  matrixMinutes: number | null;
  estimated: boolean;
  note?: string;
  startedAt: string;
  exclude: Set<string>;
  origin: Origin;            // 本次路线的起点（换地点时为当时的位置）
}

function defaultSettings(): DrawSettings {
  const saved = storage.getSettings() || {};
  const h = nyHour();
  return {
    minutes: (saved.minutes as Minutes) || 30,
    interest: saved.interest && INTERESTS.includes(saved.interest) ? saved.interest : 'random',
    freeFirst: saved.freeFirst ?? true,
    includeIndoor: saved.includeIndoor ?? (h >= 10 && h < 17), // 白天默认包含有开放时间的场馆
    includeBooking: saved.includeBooking ?? false,
  };
}

const readHash = (): RouteName => {
  const h = location.hash.replace('#', '') as RouteName;
  return ROUTES.includes(h) ? h : 'home';
};

export function App() {
  const [route, setRouteState] = useState<RouteName>(readHash());
  const [data, setData] = useState<PlacesFile | null>(null);
  const [dataError, setDataError] = useState<string | null>(null);
  const [settings, setSettingsState] = useState<DrawSettings>(defaultSettings);
  const [mode, setMode] = useState<Mode>('real');
  const [geo, setGeo] = useState<GeoState>({ status: 'idle' });
  const [gState, setGState] = useState<GoogleState>({ status: googleConfigured() ? 'idle' : 'nokey' });
  const [session, setSession] = useState<Session | null>(null);
  const [drawing, setDrawing] = useState(false);
  const [drawResult, setDrawResult] = useState<DrawResult | null>(null);
  const [history, setHistoryState] = useState<HistoryEntry[]>(storage.getHistory());
  const [favorites, setFavoritesState] = useState<string[]>(storage.getFavorites());
  const [revealKey, setRevealKey] = useState<string | null>(null);
  const [dataVersion, setDataVersion] = useState(0);
  const drawToken = useRef(0);
  const geoRequest = useRef<AbortController | null>(null);

  const go = useCallback((r: RouteName) => {
    if (location.hash !== '#' + r) location.hash = r;
    setRouteState(r);
    window.scrollTo(0, 0);
  }, []);

  useEffect(() => {
    const on = () => setRouteState(readHash());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);

  useEffect(() => {
    loadPlaces().then(setData).catch((e) => setDataError(e.message));
  }, [dataVersion]);

  // Google 授权失败（key 无效/未开 API/域名不在白名单）时，Maps 会调用全局 gm_authFailure
  useEffect(() => {
    const on = () => setGState({ status: 'error', message: 'Google 拒绝了这个 API key：请检查 key 的网站限制、已启用的 API 和结算账号。' });
    window.addEventListener('sw-google-auth-failed', on);
    return () => window.removeEventListener('sw-google-auth-failed', on);
  }, []);

  const ensureGoogle = useCallback(async () => {
    if (!googleConfigured()) { setGState({ status: 'nokey' }); return false; }
    setGState({ status: 'loading' });
    try { await loadGoogle(); setGState({ status: 'ready' }); return true; } catch (e) {
      const ge = e as GoogleError;
      setGState({ status: ge.kind === 'nokey' ? 'nokey' : 'error', message: ge.message });
      return false;
    }
  }, []);

  const setSettings = (s: DrawSettings) => { setSettingsState(s); storage.setSettings(s); setDrawResult(null); };
  const setHistory = (h: HistoryEntry[]) => { setHistoryState(h); storage.setHistory(h); };
  const setFavorites = (f: string[]) => { setFavoritesState(f); storage.setFavorites(f); };

  const requestLocation = useCallback(async () => {
    geoRequest.current?.abort();
    const request = new AbortController();
    geoRequest.current = request;
    setGeo({ status: 'requesting' });
    const g = await getPosition({ signal: request.signal });
    if (geoRequest.current === request && !request.signal.aborted) {
      geoRequest.current = null;
      setGeo(g);
    }
  }, []);

  const cancelLocation = useCallback(() => {
    geoRequest.current?.abort();
    geoRequest.current = null;
    setGeo(g => g.status === 'requesting' ? { status: 'idle' } : g);
  }, []);

  useEffect(() => {
    if (route !== 'setup' || mode !== 'real') cancelLocation();
  }, [route, mode, cancelLocation]);
  useEffect(() => () => geoRequest.current?.abort(), []);

  // 刷新 #setup 后，定位和地图都处于 idle。由明确的点击同时重新启动，
  // 不自动弹出权限请求，也不能只启动定位而把地图永远留在 idle。
  const retryLocation = () => {
    void requestLocation();
    if (gState.status === 'idle') void ensureGoogle();
  };

  const startReal = (minutes?: Minutes) => {
    if (minutes) setSettings({ ...settings, minutes });
    setMode('real');
    setDrawResult(null);
    go('setup');
    requestLocation();
    ensureGoogle();
  };
  const startDemo = (minutes?: Minutes) => {
    cancelLocation();
    if (minutes) setSettings({ ...settings, minutes });
    setMode('demo');
    setDrawResult(null);
    go('setup');
    if (googleConfigured()) ensureGoogle();
  };

  const origin: Origin | null = mode === 'demo'
    ? { lat: COLUMBIA_DEMO_ORIGIN.lat, lng: COLUMBIA_DEMO_ORIGIN.lng, source: 'demo' }
    : geo.status === 'ok' ? geo.pos : null;
  const outside = mode === 'real' && origin ? !inServiceArea(origin) : false;

  /** 演示模式能否用 Google 真实路线：需要 Google 已就绪，且有已核实定位的地点 */
  const realPoolSize = useMemo(() => data ? dispatchPool({ places: data.places, settings, mode: 'real', useGoogle: true, exclude: new Set() }).length : 0, [data, settings]);
  const demoPoolSize = useMemo(() => data ? dispatchPool({ places: data.places, settings, mode: 'demo', useGoogle: false, exclude: new Set() }).length : 0, [data, settings]);
  const useGoogleNow = gState.status === 'ready' && (mode === 'real' || realPoolSize > 0);

  const doDraw = useCallback(async (from: Origin, exclude: Set<string>, keepMode?: Mode) => {
    if (!data) return null;
    const m = keepMode || mode;
    const useGoogle = m === 'real' ? true : (gState.status === 'ready' && realPoolSize > 0);
    const token = ++drawToken.current;
    setDrawing(true);
    setDrawResult(null);
    let res: DrawResult;
    try {
      res = await drawDestination({ places: data.places, origin: from, settings, mode: m, useGoogle, exclude, history });
    } catch (e) {
      res = { kind: 'none', requests: 0, reason: '路线服务请求失败', detail: (e as Error).message + '。请检查网络后重试。' };
    }
    if (token !== drawToken.current) return null;
    setDrawing(false);
    setDrawResult(res);
    if (res.kind === 'ok') {
      exclude.add(res.place.id);
      setSession({ mode: m, useGoogle, place: res.place, matrixMinutes: res.matrixMinutes, estimated: res.estimated, note: res.note, startedAt: new Date().toISOString(), exclude, origin: from });
      return res;
    }
    return res;
  }, [data, mode, gState.status, realPoolSize, settings, history]);

  const onDraw = async () => {
    if (!origin) return;
    if (mode === 'real' && gState.status !== 'ready') return;
    const res = await doDraw(origin, new Set());
    if (res?.kind === 'ok') go('explore');
  };

  const finish = (status: HistoryStatus, routeMinutes?: number) => {
    if (!session) return;
    const entry: HistoryEntry = {
      key: `${Date.now()}-${session.place.id}`, placeId: session.place.id, at: new Date().toISOString(),
      mode: session.mode, minutes: settings.minutes, routeMinutes, status,
    };
    setHistory([entry, ...history]);
    setSession(null);
    if (status === 'ended') { go('home'); return; }
    setRevealKey(entry.key);
    go('reveal');
  };

  const content = () => {
    if (dataError) return <div className="screen"><div className="card error">地点数据读取失败：{dataError}</div></div>;
    if (!data) return <div className="screen"><div className="loading">正在读取地点库…</div></div>;
    switch (route) {
      case 'setup':
        return (
          <Setup
            mode={mode} geo={geo} origin={origin} outside={outside} gState={gState}
            settings={settings} setSettings={setSettings}
            realPoolSize={realPoolSize} demoPoolSize={demoPoolSize} useGoogleNow={useGoogleNow}
            drawing={drawing} drawResult={drawResult}
            onRetryGeo={retryLocation} onCancelGeo={cancelLocation} onRetryGoogle={ensureGoogle}
            onDraw={onDraw} onSwitchDemo={() => startDemo()} onGo={go}
          />
        );
      case 'explore':
        if (!session) return <Home onStartReal={startReal} onStartDemo={startDemo} settings={settings} setSettings={setSettings} onGo={go} />;
        return (
          <Explore
            key={session.place.id + session.startedAt}
            session={session} settings={settings}
            drawing={drawing} drawResult={drawResult}
            onSwap={async (from) => { const r = await doDraw(from, session.exclude, session.mode); return r; }}
            onFinish={finish}
          />
        );
      case 'reveal': {
        const entry = history.find((h) => h.key === revealKey) || history[0];
        const place = entry && data.places.find((p) => p.id === entry.placeId);
        if (!entry || !place) return <Mine places={data.places} history={history} favorites={favorites} setFavorites={setFavorites} setHistory={setHistory} onGo={go} />;
        return (
          <Reveal
            place={place} entry={entry}
            favorite={favorites.includes(place.id)}
            onToggleFav={() => setFavorites(favorites.includes(place.id) ? favorites.filter((f) => f !== place.id) : [place.id, ...favorites])}
            onRate={(rating) => setHistory(history.map((h) => (h.key === entry.key ? { ...h, rating } : h)))}
            onAgain={() => { setSession(null); setDrawResult(null); go('setup'); if (mode === 'real') requestLocation(); }}
            onGo={go}
          />
        );
      }
      case 'mine':
        return <Mine places={data.places} history={history} favorites={favorites} setFavorites={setFavorites} setHistory={setHistory} onGo={go} />;
      case 'catalog':
        return <Catalog file={data} settings={settings} onGo={go} />;
      case 'tools':
        return <Tools places={data.places} gState={gState} ensureGoogle={ensureGoogle} onSaved={() => setDataVersion((v) => v + 1)} />;
      case 'about':
        return <About gState={gState} onKeyChanged={() => { location.reload(); }} />;
      default:
        return <Home onStartReal={startReal} onStartDemo={startDemo} settings={settings} setSettings={setSettings} onGo={go} />;
    }
  };

  return (
    <div className={`app route-${route}`}>
      {content()}
      {route !== 'explore' && <NavBar route={route} onGo={go} hasSession={!!session} />}
    </div>
  );
}

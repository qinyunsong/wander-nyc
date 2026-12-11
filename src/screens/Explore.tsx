import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { DrawSettings, HistoryStatus, Origin, WalkRoute } from '../lib/types';
import type { Session } from '../App';
import type { DrawResult } from '../lib/picker';
import { walkingRoute } from '../lib/google';
import { watchPosition, type GeoState } from '../lib/geolocation';
import { haversine, pointAlong, projectOnPath } from '../lib/geo';
import { fmtDistance, fmtMinutes } from '../lib/format';
import { COST_LABEL } from '../lib/data';
import { MapView } from '../components/MapView';
import { DemoMap } from '../components/DemoMap';
import { Modal } from '../components/Modal';
import { Icon } from '../components/Icon';

/*
 * 到达判断（我们自己的逻辑，不是 Google 提供的）：
 *  - 自动到达：离路线终点 ≤ 35 米 + min(定位误差, 50 米)，且定位误差 ≤ 80 米
 *  - 接近：≤ 150 米 + min(误差, 100 米) 时显示“我已到达”手动确认；定位误差 > 80 米时也始终显示
 *  - 偏离提示：离路线 > 60 米 + min(误差, 60 米) 连续 3 次 → 提示，可手动“重新规划”（不自动改路线）
 */
const OFF_ROUTE_HITS = 3;

function maneuverIcon(m?: string) {
  if (!m) return '↑';
  if (m.includes('LEFT')) return m.includes('U_TURN') ? '↶' : '↰';
  if (m.includes('RIGHT')) return m.includes('U_TURN') ? '↷' : '↱';
  return '↑';
}

export function Explore({ session, settings, drawing, drawResult, onSwap, onFinish }: {
  session: Session; settings: DrawSettings;
  drawing: boolean; drawResult: DrawResult | null;
  onSwap: (from: Origin) => Promise<DrawResult | null>;
  onFinish: (s: HistoryStatus, routeMinutes?: number) => void;
}) {
  const { place, useGoogle, origin } = session;
  const real = session.mode === 'real';
  const [route, setRoute] = useState<WalkRoute | null>(null);
  const [routing, setRouting] = useState(useGoogle);
  const [routeErr, setRouteErr] = useState<string | null>(null);
  const [mapErr, setMapErr] = useState<string | null>(null);
  const [pos, setPos] = useState<Origin>(origin);
  const [lastFix, setLastFix] = useState(Date.now());
  const [geoErr, setGeoErr] = useState<string | null>(null);
  const [offHits, setOffHits] = useState(0);
  const [progress, setProgress] = useState(0); // 示意演示进度 0–1
  const [modal, setModal] = useState<null | 'early' | 'end' | 'far'>(null);
  const [showSteps, setShowSteps] = useState(false);
  const [swapMsg, setSwapMsg] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());
  const watchKey = useRef(0);

  const computeRoute = useCallback(async (from: Origin) => {
    if (!useGoogle) return;
    setRouting(true); setRouteErr(null);
    try {
      const r = await walkingRoute(from, place);
      setRoute(r); setOffHits(0);
    } catch (e) {
      setRouteErr((e as Error).message || '路线请求失败');
    } finally { setRouting(false); }
  }, [useGoogle, place]);

  useEffect(() => { computeRoute(origin); }, [computeRoute, origin]);

  // 真实模式：页面打开期间持续更新位置
  const [watchNonce, setWatchNonce] = useState(0);
  useEffect(() => {
    if (!real) return;
    watchKey.current++;
    const stop = watchPosition(
      (o) => { setPos(o); setLastFix(Date.now()); setGeoErr(null); },
      (s: GeoState) => setGeoErr(s.status === 'error' ? s.message : '定位暂时不可用'),
    );
    return stop;
  }, [real, watchNonce]);

  // 屏幕常亮（浏览器支持时）；不承诺锁屏/后台定位
  useEffect(() => {
    let lock: any = null;
    const req = async () => { try { lock = await (navigator as any).wakeLock?.request('screen'); } catch { /* 不支持或被拒绝 */ } };
    if (real) req();
    const onVis = () => { if (document.visibilityState === 'visible' && real) { req(); setWatchNonce((n) => n + 1); } };
    document.addEventListener('visibilitychange', onVis);
    return () => { document.removeEventListener('visibilitychange', onVis); try { lock?.release(); } catch { /* ignore */ } };
  }, [real]);

  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 5000); return () => clearInterval(t); }, []);

  const acc = real ? pos.accuracy ?? 999 : 10;
  const proj = useMemo(() => (route ? projectOnPath(pos, route.path) : null), [route, pos]);
  const distToEnd = route ? haversine(pos, route.end) : NaN;
  const speed = route && route.durationMin > 0 ? route.distanceM / route.durationMin : 80;
  const remainingM = proj ? proj.remainingM : NaN;
  const arriveR = 35 + Math.min(acc, 50);
  const arrived = useGoogle ? (route ? distToEnd <= arriveR && acc <= 80 : false) : progress >= 1;
  const near = useGoogle ? (route ? distToEnd <= 150 + Math.min(acc, 100) : false) : progress >= 0.8;
  const offRoute = real && offHits >= OFF_ROUTE_HITS && !arrived;

  // 偏离计数：每次真实定位更新时判断
  useEffect(() => {
    if (!real || !proj) return;
    const limit = 60 + Math.min(acc, 60);
    setOffHits((h) => (proj.offRouteM > limit ? h + 1 : 0));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pos]);

  const currentStep = useMemo(() => {
    if (!route || !proj) return 0;
    let cum = 0;
    for (let i = 0; i < route.steps.length; i++) { cum += route.steps[i].distanceM; if (proj.alongM < cum) return i; }
    return Math.max(0, route.steps.length - 1);
  }, [route, proj]);

  const simulateStep = () => {
    if (useGoogle && route) {
      const total = route.distanceM || 1;
      const along = Math.min(total, (proj?.alongM || 0) + total * 0.25);
      const p = pointAlong(route.path, along);
      setPos({ ...p, accuracy: 10, source: 'demo' });
    } else setProgress((x) => Math.min(1, x + 0.25));
  };

  const routeMinutes = route ? route.durationMin : undefined;
  const swap = async () => {
    setSwapMsg(null);
    const r = await onSwap(pos);
    if (r && r.kind === 'none') setSwapMsg(`${r.reason}。${r.detail}`);
  };

  const age = Math.round((now - lastFix) / 1000);

  return (
    <main className="screen explore">
      <div className="explore-map">
        {useGoogle ? (
          mapErr ? (
            <div className="map-wrap map-failed" role="alert"><b>地图加载失败</b><p>{mapErr}</p><button className="btn small" onClick={() => location.reload()}>重新加载</button></div>
          ) : (
            <MapView path={route?.path || null} user={pos} dest={route?.end || null} startLabel={real ? undefined : '哥大'} onError={setMapErr} />
          )
        ) : <DemoMap progress={progress} />}
        <div className="map-top">
          {real ? (
            <span className={`chip ${acc > 80 ? 'warn' : ''}`}>{geoErr ? '定位中断' : `定位 ±${Math.round(acc)}m · ${age < 5 ? '刚刚' : `${age}秒前`}`}</span>
          ) : <span className="chip demo">{useGoogle ? '演示 · 哥大出发' : '示意演示 · 非真实导航'}</span>}
        </div>
      </div>

      <section className="explore-panel">
        <div className="grabber" aria-hidden="true" />
        {real && geoErr && (
          <div className="banner error" role="alert"><span>{geoErr}</span><button className="link" onClick={() => setWatchNonce((n) => n + 1)}>重试定位</button></div>
        )}
        {real && !geoErr && acc > 80 && <div className="banner warn">定位误差约 ±{Math.round(acc)} 米，到了可手动确认。</div>}
        {offRoute && (
          <div className="banner warn" role="alert"><span>好像偏离了路线</span><button className="link" onClick={() => computeRoute(pos)}>从这里重新规划</button></div>
        )}
        {session.note && <div className="banner info">{session.note}</div>}
        {swapMsg && <div className="banner warn" role="alert">{swapMsg}</div>}
        {routeErr && (
          <div className="banner error" role="alert"><span>路线请求失败：{routeErr}</span><button className="link" onClick={() => computeRoute(pos)}>重试</button></div>
        )}

        <div className={`mystery ${arrived ? 'arrived' : ''}`}>
          <div className="mystery-badge" aria-hidden="true">{arrived ? '!' : '?'}</div>
          <div className="mystery-text">
            <p className="eyebrow">{arrived ? '你到了' : '神秘地点'}</p>
            <p className="hint">{place.hint}</p>
            <p className="meta-line">
              <span><Icon name="ticket" size={14} />{COST_LABEL[place.costLevel]}</span>
              {place.hasHours && <span><Icon name="clock" size={14} />有开放时间</span>}
              {place.needsBooking && <span>可能需预约</span>}
              {place.condition === '安静参访' && <span>请安静参访</span>}
            </p>
          </div>
        </div>

        {useGoogle && (
          <div className="walk-info">
            {routing && !route && <p className="muted"><span className="spinner" aria-hidden="true" /> 正在计算步行路线…</p>}
            {route && (
              <p className="walk-stats">
                <span><b>{fmtDistance(remainingM)}</b><small>剩余</small></span>
                <span><b>{fmtMinutes(remainingM / speed)}</b><small>预计还需</small></span>
                <span><b>{fmtMinutes(route.durationMin)}</b><small>全程 · Google</small></span>
              </p>
            )}
          </div>
        )}

        {route && (
          <div className="steps">
            <button className="steps-toggle" aria-expanded={showSteps} onClick={() => setShowSteps(!showSteps)}>
              <span className="step-icon" aria-hidden="true">{maneuverIcon(route.steps[currentStep]?.maneuver)}</span>
              <span className="step-now">{route.steps[currentStep]?.text || '沿路线前行'}</span>
              <span className="caret">{showSteps ? '收起' : `${route.steps.length} 步`}</span>
            </button>
            {route.warnings.length > 0 && (
              <ul className="warnings">{route.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>
            )}
            {showSteps && (
              <ol className="step-list">
                {route.steps.map((st, i) => (
                  <li key={i} className={i === currentStep ? 'current' : i < currentStep ? 'done' : ''}>
                    <span className="step-icon" aria-hidden="true">{maneuverIcon(st.maneuver)}</span>
                    <span>{st.text}</span>
                    <small>{fmtDistance(st.distanceM)}</small>
                  </li>
                ))}
              </ol>
            )}
            <p className="fine">步行路线可能不完整，请留意路况。</p>
          </div>
        )}

        <div className="main-action">
          {arrived ? (
            <button className="btn primary big reveal-btn" onClick={() => onFinish('arrived', routeMinutes)}>揭晓目的地</button>
          ) : (near || (real && acc > 80)) ? (
            <button className="btn primary big" onClick={() => (near ? onFinish('arrived', routeMinutes) : setModal('far'))}>我已到达</button>
          ) : !real ? (
            <button className="btn navy big" onClick={simulateStep} disabled={useGoogle && !route}><Icon name="walk" /> 模拟前进一段</button>
          ) : null}
        </div>

        <div className="sub-actions">
          {useGoogle && <button onClick={() => computeRoute(pos)} disabled={routing}><Icon name="refresh" size={18} />重新规划</button>}
          <button onClick={swap} disabled={drawing}><Icon name="shuffle" size={18} />{drawing ? '换地点中…' : '换一个'}</button>
          {!arrived && <button onClick={() => setModal('early')}><Icon name="eye" size={18} />提前揭晓</button>}
          <button className="danger" onClick={() => setModal('end')}><Icon name="flag" size={18} />结束</button>
        </div>
        {real && <p className="fine center">保持页面打开以更新位置</p>}
      </section>

      {modal === 'early' && (
        <Modal title="现在就揭晓吗？" onClose={() => setModal(null)} actions={<><button className="btn quiet" onClick={() => setModal(null)}>继续走</button><button className="btn primary" onClick={() => onFinish('revealed_early', routeMinutes)}>揭晓</button></>}>
          <p>揭晓后惊喜感会少一点。</p>
        </Modal>
      )}
      {modal === 'far' && (
        <Modal title="确认已经到达？" onClose={() => setModal(null)} actions={<><button className="btn quiet" onClick={() => setModal(null)}>还没到</button><button className="btn primary" onClick={() => onFinish('arrived', routeMinutes)}>我确实到了</button></>}>
          <p>{isFinite(distToEnd) ? `按当前定位，你距离终点约 ${fmtDistance(distToEnd)}，` : ''}定位误差约 ±{Math.round(acc)} 米。如果你已经站在目的地，可以直接确认。</p>
        </Modal>
      )}
      {modal === 'end' && (
        <Modal title="结束这次探索？" onClose={() => setModal(null)} actions={<><button className="btn quiet" onClick={() => setModal(null)}>继续</button><button className="btn primary danger" onClick={() => onFinish('ended')}>结束</button></>}>
          <p>目的地不会揭晓。</p>
        </Modal>
      )}
    </main>
  );
}

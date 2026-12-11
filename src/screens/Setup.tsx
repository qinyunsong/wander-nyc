import { useState } from 'react';
import type { DrawSettings, Interest, Mode, Origin } from '../lib/types';
import { INTERESTS } from '../lib/types';
import type { GeoState } from '../lib/geolocation';
import type { DrawResult } from '../lib/picker';
import type { GoogleState, RouteName } from '../App';
import { INTEREST_LABEL } from '../lib/data';
import { DurationPicker } from '../components/DurationPicker';
import { WalkHero } from '../components/WalkHero';
import { Icon, type IconName } from '../components/Icon';

/** 六个分类，固定顺序：第一行 随缘/公园花园/河岸观景，第二行 建筑街巷/艺术文化/市集小店 */
const INTEREST_ICONS: Record<Interest, IconName> = { random: 'sparkle', park: 'leaf', waterfront: 'wave', architecture: 'building', culture: 'palette', market: 'bag' };

interface Props {
  mode: Mode; geo: GeoState; origin: Origin | null; outside: boolean; gState: GoogleState;
  settings: DrawSettings; setSettings: (s: DrawSettings) => void;
  realPoolSize: number; demoPoolSize: number; useGoogleNow: boolean;
  drawing: boolean; drawResult: DrawResult | null;
  onRetryGeo: () => void; onCancelGeo: () => void; onRetryGoogle: () => void; onDraw: () => void; onSwitchDemo: () => void; onGo: (r: RouteName) => void;
}

function Toggle({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <label className="toggle">
      <span className="toggle-text"><b>{label}</b>{hint && <small>{hint}</small>}</span>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="track" aria-hidden="true"><span /></span>
    </label>
  );
}

export function Setup(p: Props) {
  const { mode, geo, settings: s, setSettings, gState } = p;
  const [editDur, setEditDur] = useState(false);

  const origin = () => {
    if (mode === 'demo') return <p className="origin-line"><Icon name="pin" size={18} /> 哥大出发 <span className="badge">演示</span></p>;
    if (geo.status === 'idle') return (
      <div>
        <p className="origin-line"><Icon name="pin" size={18} /> 获取位置后开始探索</p>
        <button className="btn small navy" onClick={p.onRetryGeo}>获取我的位置</button>
      </div>
    );
    if (geo.status === 'requesting') return (
      <div>
        <p className="origin-line" role="status"><span className="spinner" aria-hidden="true" /> 正在获取你的位置…
          <button className="link" onClick={p.onCancelGeo}>取消定位</button>
        </p>
        <p className="fine">请允许定位，最多等待 15 秒。</p>
      </div>
    );
    if (geo.status === 'error') {
      return (
        <div className="alert" role="alert">
          <p><b>没拿到你的位置。</b>{geo.message}</p>
          <div className="row">
            {geo.code !== 'unsupported' && geo.code !== 'insecure' && <button className="btn small navy" onClick={p.onRetryGeo}>重试定位</button>}
            <button className="btn small quiet" onClick={p.onSwitchDemo}>从哥大体验</button>
          </div>
        </div>
      );
    }
    if (p.outside) {
      return (
        <div className="alert" role="alert">
          <p><b>你不在曼哈顿服务范围内。</b></p>
          <div className="row">
            <button className="btn small navy" onClick={p.onRetryGeo}>重新定位</button>
            <button className="btn small quiet" onClick={p.onSwitchDemo}>从哥大体验</button>
          </div>
        </div>
      );
    }
    return (
      <p className="origin-line">
        <Icon name="locate" size={18} /> 当前位置 <span className="muted">±{Math.round(geo.pos.accuracy ?? 0)} 米</span>
        <button className="link" onClick={p.onRetryGeo}>刷新</button>
      </p>
    );
  };

  const google = () => {
    if (gState.status === 'loading') return <p className="origin-line muted"><span className="spinner" aria-hidden="true" /> 正在连接地图…</p>;
    if (mode !== 'real') return null;
    if (gState.status === 'nokey') {
      return (
        <div className="alert" role="alert">
          <p><b>地图尚未接通</b>，暂时无法真实导航。</p>
          <div className="row"><button className="btn small quiet" onClick={p.onSwitchDemo}>从哥大体验</button></div>
        </div>
      );
    }
    if (gState.status === 'error') {
      return (
        <div className="alert" role="alert">
          <p><b>地图连接失败。</b>{gState.message}</p>
          <div className="row"><button className="btn small navy" onClick={p.onRetryGoogle}>重试</button><button className="btn small quiet" onClick={p.onSwitchDemo}>从哥大体验</button></div>
        </div>
      );
    }
    return null;
  };

  const blocked = mode === 'real'
    ? (geo.status === 'idle' ? '请先定位' : geo.status === 'requesting' ? '等待定位' : geo.status === 'error' ? '定位未完成' : p.outside ? '不在服务范围' : gState.status !== 'ready' ? '地图未接通' : null)
    : null;

  return (
    <main className="screen setup">
      <header className="screen-head">
        <button className="back" onClick={() => p.onGo('home')} aria-label="返回首页"><Icon name="back" size={22} /></button>
        <h1>出发前</h1>
      </header>

      <div className="setup-grid">
        <div className="setup-art">
          <WalkHero minutes={s.minutes} state={p.drawing ? 'drawing' : 'idle'} compact />
        </div>

        <div className="setup-form">
          <section className="block">{origin()}{google()}</section>

          <section className="block">
            {editDur ? (
              <DurationPicker value={s.minutes} onChange={(m) => { setSettings({ ...s, minutes: m }); setEditDur(false); }} label="走多久？" />
            ) : (
              <p className="summary-line">
                <Icon name="clock" size={18} /> 单程 <b>{s.minutes} 分钟</b>
                <button className="link" onClick={() => setEditDur(true)}>修改</button>
              </p>
            )}
          </section>

          <section className="block interest-block">
            <h2 className="field-label" id="interest-title">今天想去哪？</h2>
            <div className="interest-grid" role="radiogroup" aria-labelledby="interest-title">
              {INTERESTS.map((i) => (
                <button key={i} type="button" role="radio" aria-checked={s.interest === i} className={s.interest === i ? 'on' : ''}
                  onClick={() => { if (s.interest !== i) setSettings({ ...s, interest: i }); }}>
                  <Icon name={INTEREST_ICONS[i]} size={16} />
                  <span>{INTEREST_LABEL[i]}</span>
                </button>
              ))}
            </div>
          </section>

          <details className="fold more">
            <summary>更多偏好</summary>
            <Toggle checked={s.freeFirst} onChange={(v) => setSettings({ ...s, freeFirst: v })} label="免费优先" />
            <Toggle checked={s.includeIndoor} onChange={(v) => setSettings({ ...s, includeIndoor: v })} label="包含室内场馆" hint="开放时间以官网为准" />
            <Toggle checked={s.includeBooking} onChange={(v) => setSettings({ ...s, includeBooking: v })} label="包含需预约的体验" />
          </details>

          {p.drawResult?.kind === 'none' && !p.drawing && (
            <div className="alert" role="alert">
              <p><b>{p.drawResult.reason}</b></p>
              <p className="muted">{p.drawResult.detail}</p>
            </div>
          )}

          <div className="cta">
            <button className="btn primary big" disabled={!!blocked || p.drawing} onClick={p.onDraw} aria-busy={p.drawing}>
              {p.drawing ? '正在抽取…' : blocked ? `抽一个目的地 · ${blocked}` : '抽一个目的地'}
            </button>
          </div>
        </div>
      </div>
    </main>
  );
}

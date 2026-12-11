import { useMemo, useState } from 'react';
import type { DrawSettings, Place } from '../lib/types';
import type { RouteName } from '../App';
import { baseStatus, displayName, eligibility, INTEREST_LABEL, type PlacesFile } from '../lib/data';
import { Icon, placeIcon } from '../components/Icon';

const PAGE = 40;

export function Catalog({ file, settings, onGo }: { file: PlacesFile; settings: DrawSettings; onGo: (r: RouteName) => void }) {
  const [q, setQ] = useState('');
  const [region, setRegion] = useState('');
  const [status, setStatus] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [limit, setLimit] = useState(PAGE);
  const places = file.places;
  const regions = useMemo(() => [...new Map(places.map((p) => [p.region.code, p.region.name])).entries()], [places]);

  const stats = useMemo(() => {
    const ok = places.filter((p) => baseStatus(p).tone === 'ok').length;
    return { ok, off: places.length - ok };
  }, [places]);

  const filtered = useMemo(() => {
    const k = q.trim().toLowerCase();
    return places.filter((p) =>
      (!region || p.region.code === region) &&
      (!status || (status === 'ok') === (baseStatus(p).tone === 'ok')) &&
      (!k || [p.id, p.name, p.address, p.category, p.highlight, p.region.name].join(' ').toLowerCase().includes(k)));
  }, [places, q, region, status]);

  const ids = places.map((p) => p.id);
  const idsOk = ids.length === 216 && new Set(ids).size === 216;

  return (
    <main className="screen catalog">
      <header className="screen-head"><h1>地点目录</h1><span className="count">{places.length}</span></header>
      {!idsOk && <div className="alert" role="alert"><p>地点数据条数或 ID 异常，请检查 places.json。</p></div>}

      <div className="filters search">
        <Icon name="search" size={18} />
        <input type="search" placeholder="搜索名称、地址、类别" value={q} onChange={(e) => { setQ(e.target.value); setLimit(PAGE); }} aria-label="搜索地点" />
      </div>
      <div className="filters">
        <select value={region} onChange={(e) => { setRegion(e.target.value); setLimit(PAGE); }} aria-label="片区">
          <option value="">全部片区</option>
          {regions.map(([c, n]) => <option key={c} value={c}>{n}</option>)}
        </select>
        <select value={status} onChange={(e) => { setStatus(e.target.value); setLimit(PAGE); }} aria-label="状态">
          <option value="">全部状态</option>
          <option value="ok">可探索（{stats.ok}）</option>
          <option value="off">暂不可探索（{stats.off}）</option>
        </select>
      </div>
      {(q || region || status) && <p className="fine">{filtered.length} 条结果</p>}

      <ul className="plain-list">
        {filtered.slice(0, limit).map((p) => <Row key={p.id} p={p} open={open === p.id} onToggle={() => setOpen(open === p.id ? null : p.id)} settings={settings} />)}
      </ul>
      {limit < filtered.length && <button className="btn quiet wide" onClick={() => setLimit(limit + PAGE)}>显示更多</button>}
      <p className="fine center"><button className="link subtle" onClick={() => onGo('tools')}>地点核对工具</button></p>
    </main>
  );
}

function Row({ p, open, onToggle, settings }: { p: Place; open: boolean; onToggle: () => void; settings: DrawSettings }) {
  const s = baseStatus(p);
  const el = eligibility(p, settings, 'real');
  const n = displayName(p);
  const ok = s.tone === 'ok';
  return (
    <li className={`catalog-row ${open ? 'open' : ''}`}>
      <button className="row-head" onClick={onToggle} aria-expanded={open}>
        <span className={`row-icon ${ok ? 'ok' : ''}`}><Icon name={placeIcon(p.interests)} size={18} /></span>
        <span className="pname">
          <b>{n.zh}</b>{n.en && <span className="en" lang="en"> {n.en}</span>}
          <small>{p.region.name} · {p.category}</small>
          <span className="row-facts">
            <span>{p.cost}</span>
            {p.needsBooking && <span>需预约</span>}
            {p.hasHours && !p.needsBooking && <span>有开放时间</span>}
          </span>
        </span>
        <span className={`avail ${ok ? 'ok' : ''}`}>{ok ? '可探索' : '暂不可探索'}</span>
      </button>
      {open && (
        <div className="row-detail">
          <dl className="facts small">
            <div><dt>位置 / 建议入口</dt><dd lang="en">{p.address}</dd></div>
            <div><dt>为什么值得去</dt><dd>{p.highlight}</dd></div>
            <div><dt>开放、预约与提醒</dt><dd>{p.notes}</dd></div>
            <div><dt>费用</dt><dd>{p.cost}</dd></div>
            {!ok && <div><dt>暂不可探索的原因</dt><dd>{s.label}</dd></div>}
            <div><dt>链接</dt><dd>{p.sourceUrl && <a href={p.sourceUrl} target="_blank" rel="noopener noreferrer">资料来源</a>} {p.mapSearchUrl && <a href={p.mapSearchUrl} target="_blank" rel="noopener noreferrer">地图搜索</a>}</dd></div>
          </dl>
          <details className="maint">
            <summary>维护信息</summary>
            <dl className="facts small">
              <div><dt>ID / 参访条件</dt><dd>{p.id} · {p.condition}</dd></div>
              <div><dt>资料核验 / 入口</dt><dd>{p.verifyStatus} / {p.entranceStatus}</dd></div>
              <div><dt>定位</dt><dd>{p.nav.entrance ? `实地入口已记录（±${Math.round(p.nav.entrance.accuracy || 0)}m）` : p.nav.placeIdStatus === 'verified' ? `Place ID 已确认：${p.nav.placeId}` : '无 Place ID、无已核实入口坐标'}</dd></div>
              <div><dt>兴趣分类</dt><dd>{p.interests.length ? p.interests.map((i) => INTEREST_LABEL[i]).join('、') : '仅“随缘”'}</dd></div>
              <div><dt>揭晓前提示（模板）</dt><dd>{p.hint}</dd></div>
              <div><dt>按当前设置能否抽到</dt><dd>{el.ok ? '可以' : el.reasons.join('；')}</dd></div>
            </dl>
          </details>
        </div>
      )}
    </li>
  );
}

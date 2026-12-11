import { useMemo, useState } from 'react';
import type { Place, PlaceNav } from '../lib/types';
import type { GoogleState } from '../App';
import { searchPlaceCandidates } from '../lib/google';
import { getPosition } from '../lib/geolocation';
import { storage } from '../lib/storage';
import { baseStatus, hasReliableLocation } from '../lib/data';

type Cand = { id: string; name: string; address: string };
type RowState = { loading?: boolean; error?: string; cands?: Cand[]; gpsMsg?: string };

/**
 * 地点核对（给网站维护者用）。
 * - 用 Google 文字搜索为地点找 Place ID，人工确认后才保存。只保存 Place ID（Google 允许长期保存），
 *   搜索结果里的名称、地址不保存。
 * - 在现场时可用手机 GPS 记录入口坐标——这是你自己采集的数据，可以长期保存。
 * - 结果先存在本浏览器；导出 JSON 后放到 public/data/place-overrides.json 并重新部署，所有用户才能用到。
 */
export function Tools({ places, gState, ensureGoogle, onSaved }: { places: Place[]; gState: GoogleState; ensureGoogle: () => Promise<boolean>; onSaved: () => void }) {
  const [scope, setScope] = useState<'todo' | 'done' | 'all'>('todo');
  const [q, setQ] = useState('');
  const [rows, setRows] = useState<Record<string, RowState>>({});
  const [overrides, setOverridesState] = useState<Record<string, PlaceNav>>(storage.getOverrides());
  const [importText, setImportText] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [batchBusy, setBatchBusy] = useState(false);

  const save = (o: Record<string, PlaceNav>) => { setOverridesState(o); storage.setOverrides(o); onSaved(); };
  const navOf = (p: Place) => ({ ...p.nav, ...overrides[p.id] });
  const located = (p: Place) => hasReliableLocation({ ...p, nav: navOf(p) });

  const list = useMemo(() => {
    const k = q.trim().toLowerCase();
    return places.filter((p) => {
      if (k && !`${p.id} ${p.name} ${p.address}`.toLowerCase().includes(k)) return false;
      if (scope === 'todo') return !located(p) && p.operatingStatus !== 'paused';
      if (scope === 'done') return located(p);
      return true;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [places, scope, q, overrides]);

  const setRow = (id: string, r: RowState) => setRows((x) => ({ ...x, [id]: { ...x[id], ...r } }));

  const search = async (p: Place) => {
    if (!(await ensureGoogle())) { setRow(p.id, { error: 'Google 未连接，无法查找' }); return; }
    setRow(p.id, { loading: true, error: undefined, cands: undefined });
    try { setRow(p.id, { loading: false, cands: await searchPlaceCandidates(p) }); } catch (e) { setRow(p.id, { loading: false, error: (e as Error).message }); }
  };

  const batch = async () => {
    setBatchBusy(true);
    for (const p of list.slice(0, 10)) { if (!rows[p.id]?.cands) await search(p); }
    setBatchBusy(false);
  };

  const confirmId = (p: Place, c: Cand) => {
    save({ ...overrides, [p.id]: { ...navOf(p), placeId: c.id, placeIdStatus: 'verified', verifiedAt: new Date().toISOString() } });
    setRow(p.id, { cands: undefined });
  };
  const recordGps = async (p: Place) => {
    setRow(p.id, { gpsMsg: '正在定位…' });
    const g = await getPosition();
    if (g.status !== 'ok') { setRow(p.id, { gpsMsg: g.status === 'error' ? g.message : '定位失败' }); return; }
    const a = g.pos.accuracy ?? 999;
    if (a > 30) { setRow(p.id, { gpsMsg: `精度 ±${Math.round(a)} 米，太粗了（需 ≤ 30 米）。到开阔处再试。` }); return; }
    save({ ...overrides, [p.id]: { ...navOf(p), entrance: { lat: g.pos.lat, lng: g.pos.lng, accuracy: a, recordedAt: new Date().toISOString(), source: 'field-gps' } } });
    setRow(p.id, { gpsMsg: `已记录入口（±${Math.round(a)} 米）` });
  };
  const reset = (p: Place) => { const o = { ...overrides }; o[p.id] = { placeId: null, placeIdStatus: 'none', entrance: null, point: null }; save(o); };

  const exportJson = JSON.stringify({ generatedAt: new Date().toISOString(), note: '包含发布的地图参考点及本浏览器核对结果；OSM 来源定位数据遵循 ODbL，保留每条 sources。', overrides: Object.fromEntries(places.map((p) => [p.id, navOf(p)])) }, null, 1);
  const copy = async () => { try { await navigator.clipboard.writeText(exportJson); setMsg('已复制。粘贴到 public/data/place-overrides.json 后重新部署。'); } catch { setMsg('复制被浏览器拒绝，请手动全选下方文本复制。'); } };
  const doImport = () => {
    try {
      const j = JSON.parse(importText);
      const o = j.overrides || j;
      if (typeof o !== 'object') throw new Error('格式不对');
      save({ ...overrides, ...o }); setImportText(''); setMsg(`已导入 ${Object.keys(o).length} 条`);
    } catch (e) { setMsg('导入失败：' + (e as Error).message); }
  };

  const doneCount = places.filter(located).length;

  return (
    <main className="screen tools">
      <header className="screen-head"><h1>地点核对</h1></header>
      <section className="card">
        <p><b>已有定位资料：{doneCount} / 216</b></p>
        <p className="fine">支持有来源的地图参考点、人工确认的 Place ID 和实地入口 GPS。地图参考点未实地复核。查找 Place ID 需要 Google 已连接（当前：{gState.status === 'ready' ? '已连接' : gState.status === 'nokey' ? '未配置 API key' : gState.status === 'error' ? '连接失败' : '未连接'}），会计入 Places 请求用量。</p>
        <div className="tabs">
          {(['todo', 'done', 'all'] as const).map((s) => <button key={s} className={scope === s ? 'on' : ''} onClick={() => setScope(s)}>{s === 'todo' ? '待补齐' : s === 'done' ? '有定位' : '全部'}</button>)}
        </div>
        <div className="filters"><input type="search" placeholder="搜索 ID / 名称 / 地址" value={q} onChange={(e) => setQ(e.target.value)} aria-label="搜索" /></div>
        <button className="btn secondary" disabled={batchBusy || gState.status === 'nokey'} onClick={batch}>{batchBusy ? '查找中…' : '为列表前 10 条查找候选'}</button>
      </section>

      <ul className="list">
        {list.slice(0, 60).map((p) => {
          const r = rows[p.id] || {};
          const n = navOf(p);
          return (
            <li key={p.id} className="tool-row">
              <div className="tool-head">
                <span className="pid">{p.id}</span>
                <div><b>{p.name}</b><div className="meta" lang="en">{p.address}</div><div className="meta">{baseStatus({ ...p, nav: n }).label}{n.placeId && ` · ${n.placeId}`}{n.entrance && ` · 入口 ±${Math.round(n.entrance.accuracy || 0)}m`}</div></div>
              </div>
              {n.point && <details className="fold"><summary>地图参考点与来源</summary><p className="fine">{n.point.note}</p><p className="fine">{n.point.lat}, {n.point.lng} · 核对于 {n.point.checkedAt} · 未实地复核</p><p className="fine">{n.point.sources.map((s, i) => <span key={s.url}>{i > 0 && ' · '}<a href={s.url} target="_blank" rel="noopener noreferrer">{s.name}</a></span>)}</p></details>}
              <div className="row">
                <button className="btn small" disabled={r.loading || gState.status === 'nokey'} onClick={() => search(p)}>{r.loading ? '查找中…' : '查找 Place ID'}</button>
                <button className="btn small quiet" onClick={() => recordGps(p)}>我在入口，记录 GPS</button>
                {located(p) && <button className="btn small quiet danger" onClick={() => reset(p)}>撤销</button>}
              </div>
              {r.gpsMsg && <p className="fine">{r.gpsMsg}</p>}
              {r.error && <p className="fine error-text">{r.error}</p>}
              {r.cands && (
                <div className="cands">
                  {r.cands.length === 0 && <p className="fine">没有找到候选。可以去现场记录 GPS。</p>}
                  {r.cands.map((c) => (
                    <div key={c.id} className="cand">
                      <div><b lang="en">{c.name}</b><div className="meta" lang="en">{c.address}</div></div>
                      <button className="btn small primary" onClick={() => confirmId(p, c)}>就是这里</button>
                    </div>
                  ))}
                  <p className="attribution" translate="no">Google Maps</p>
                  <p className="fine">请对照地点名称与“建议入口”。公园类地点的 Place ID 可能指向公园中心，最好再到现场记录入口。</p>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {list.length > 60 && <p className="fine center">仅显示前 60 条，请用搜索缩小范围。</p>}

      <section className="card">
        <h2 className="label">导出 / 导入核对结果</h2>
        <p className="fine">新增修改先保存在本浏览器。下方 JSON 包含发布的全部定位与本次修改，保存为 <code>public/data/place-overrides.json</code> 并重新部署后对所有用户生效。</p>
        <button className="btn secondary" onClick={copy}>复制 JSON</button>
        {msg && <p className="fine">{msg}</p>}
        <textarea readOnly value={exportJson} rows={5} aria-label="导出的 JSON" />
        <textarea value={importText} onChange={(e) => setImportText(e.target.value)} rows={3} placeholder="粘贴之前导出的 JSON 以导入" aria-label="导入 JSON" />
        <button className="btn quiet" disabled={!importText.trim()} onClick={doImport}>导入</button>
      </section>
    </main>
  );
}

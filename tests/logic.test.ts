import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { DrawSettings, LatLng, Place } from '../src/lib/types';
import { eligibility, baseStatus } from '../src/lib/data';
import { drawDestination, dispatchPool, roughlyInRange } from '../src/lib/picker';
import { haversine, inServiceArea, projectOnPath, pointAlong } from '../src/lib/geo';
import { COLUMBIA_DEMO_ORIGIN } from '../src/lib/regions';
import { WINDOWS } from '../src/lib/config';
import { INTERESTS } from '../src/lib/types';

const file = JSON.parse(readFileSync(new URL('../public/data/places.json', import.meta.url), 'utf8'));
const places: Place[] = file.places;
const base: DrawSettings = { minutes: 30, interest: 'random', freeFirst: false, includeIndoor: true, includeBooking: false };
const COL: LatLng = { lat: COLUMBIA_DEMO_ORIGIN.lat, lng: COLUMBIA_DEMO_ORIGIN.lng };
/** 测试专用：假设所有地点 Place ID 已确认（只在内存里，不写回数据） */
const verified = places.map((p) => ({ ...p, nav: { ...p.nav, placeId: 'TEST_' + p.id, placeIdStatus: 'verified' as const } }));

test('数据：216 条完整、ID 唯一、原始字段齐全、没有编造坐标', () => {
  assert.equal(places.length, 216);
  assert.equal(new Set(places.map((p) => p.id)).size, 216);
  assert.equal(places[0].id, 'MH001');
  assert.equal(places[215].id, 'MH216');
  for (const p of places) {
    for (const k of ['name', 'region', 'category', 'address', 'highlight', 'cost', 'condition', 'notes', 'sourceUrl', 'mapSearchUrl', 'verifyStatus', 'entranceStatus'] as const) {
      assert.ok(p[k], `${p.id} 缺少 ${k}`);
    }
    assert.equal(p.nav.placeId, null);
    assert.equal(p.nav.entrance, null);
    assert.equal(p.image, null);
    assert.ok(!('lat' in p) && !('lng' in p));
  }
});

test('派发条件：未核实定位时真实导航池为 0，演示池不为 0', () => {
  assert.equal(dispatchPool({ places, settings: base, mode: 'real', useGoogle: true, exclude: new Set() }).length, 0);
  assert.ok(dispatchPool({ places, settings: base, mode: 'demo', useGoogle: false, exclude: new Set() }).length > 50);
  assert.equal(baseStatus(places[0]).label, '待处理：缺定位');
});

test('派发条件：暂停、条件候选、待补核永远不派发；预约项目默认排除', () => {
  const all = { ...base, includeBooking: true, includeIndoor: true };
  for (const p of verified) {
    const e = eligibility(p, all, 'real');
    if (p.operatingStatus !== 'active' || p.verifyStatus !== '有官方/机构资料') assert.equal(e.ok, false, p.id);
  }
  const booking = verified.find((p) => p.needsBooking && p.operatingStatus === 'active' && p.verifyStatus === '有官方/机构资料')!;
  assert.equal(eligibility(booking, base, 'real').ok, false);
  assert.equal(eligibility(booking, { ...base, includeBooking: true }, 'real').ok, true);
  const morris = verified.find((p) => p.id === 'MH204')!;
  assert.equal(morris.operatingStatus, 'paused');
});

test('距离粗筛：从哥大出发，15 分钟不会选到下城，60 分钟可以到更远片区', () => {
  const fid = verified.find((p) => p.region.code === '01')!;
  const morning = verified.find((p) => p.region.code === '14')!;
  assert.equal(roughlyInRange(COL, fid, 15), false);
  assert.equal(roughlyInRange(COL, morning, 15), true);
  const cp = verified.find((p) => p.region.code === '11')!;
  assert.equal(roughlyInRange(COL, cp, 60), true);
});

test('真实抽取：只接受 Google 步行时间落在档位内的地点；请求数受控', async () => {
  for (const minutes of [15, 30, 45, 60] as const) {
    const [lo, hi] = WINDOWS[minutes];
    const calls: number[] = [];
    // 假矩阵：用直线距离 × 1.3 / 80 当作“步行时间”
    const matrix = async (o: LatLng, batch: Place[]) => {
      calls.push(batch.length);
      return batch.map((place) => {
        const r = { 15: [40.8075, -73.962], 30: [40.80, -73.96], 45: [40.79, -73.97], 60: [40.78, -73.965] }[minutes]!;
        const d = haversine(o, { lat: r[0] + (Math.random() - 0.5) * 0.004, lng: r[1] }) + 300;
        return { place, minutes: (d * 1.3) / 80, meters: d * 1.3 };
      });
    };
    const res = await drawDestination({ places: verified, origin: COL, settings: { ...base, minutes }, mode: 'real', useGoogle: true, exclude: new Set(), history: [], matrix });
    assert.ok(calls.length <= 4, `请求 ${calls.length} 次`);
    assert.ok(calls.every((n) => n <= 10));
    if (res.kind === 'ok') {
      assert.ok(res.matrixMinutes! >= lo && res.matrixMinutes! <= hi, `${minutes}: ${res.matrixMinutes}`);
      assert.equal(res.estimated, false);
    }
  }
});

test('真实抽取：没有合适地点时明确返回 none，不随意派发', async () => {
  const matrix = async (_o: LatLng, batch: Place[]) => batch.map((place) => ({ place, minutes: 200, meters: 15000 }));
  const res = await drawDestination({ places: verified, origin: COL, settings: base, mode: 'real', useGoogle: true, exclude: new Set(), history: [], matrix });
  assert.equal(res.kind, 'none');
  const fail = async (_o: LatLng, batch: Place[]) => batch.map((place) => ({ place, minutes: null, meters: null }));
  const res2 = await drawDestination({ places: verified, origin: COL, settings: base, mode: 'real', useGoogle: true, exclude: new Set(), history: [], matrix: fail });
  assert.equal(res2.kind, 'none');
});

test('换一个地点：已排除的不会再出现；免费优先先抽免费', async () => {
  const exclude = new Set<string>();
  const seen = new Set<string>();
  const matrix = async (_o: LatLng, batch: Place[]) => batch.map((place) => ({ place, minutes: 30, meters: 2400 }));
  for (let i = 0; i < 8; i++) {
    const r = await drawDestination({ places: verified, origin: COL, settings: { ...base, freeFirst: true }, mode: 'real', useGoogle: true, exclude, history: [], matrix });
    assert.equal(r.kind, 'ok');
    if (r.kind === 'ok') {
      assert.ok(!seen.has(r.place.id));
      assert.equal(r.place.costLevel, 'free');
      seen.add(r.place.id); exclude.add(r.place.id);
    }
  }
});

test('最近去过的地点被抽中的概率明显降低', async () => {
  const matrix = async (_o: LatLng, batch: Place[]) => batch.map((place) => ({ place, minutes: 15, meters: 1200 }));
  const s = { ...base, minutes: 15 as const };
  const pool = dispatchPool({ places: verified, settings: s, mode: 'real', useGoogle: true, exclude: new Set() }).filter((p) => roughlyInRange(COL, p, 15));
  const recent = pool[0];
  const history = [{ key: 'x', placeId: recent.id, at: new Date().toISOString(), mode: 'real' as const, minutes: 15 as const, status: 'arrived' as const }];
  let hits = 0;
  for (let i = 0; i < 200; i++) {
    const r = await drawDestination({ places: verified, origin: COL, settings: s, mode: 'real', useGoogle: true, exclude: new Set(), history, matrix });
    if (r.kind === 'ok' && r.place.id === recent.id) hits++;
  }
  assert.ok(hits < 200 / pool.length, `命中 ${hits} 次，池 ${pool.length}`);
});

test('演示抽取（无 Google）：四档时长都能工作，并标注为估算', async () => {
  for (const minutes of [15, 30, 45, 60] as const) {
    const r = await drawDestination({ places, origin: COL, settings: { ...base, minutes }, mode: 'demo', useGoogle: false, exclude: new Set(), history: [] });
    assert.equal(r.kind, 'ok', `${minutes}`);
    if (r.kind === 'ok') { assert.equal(r.estimated, true); assert.equal(r.matrixMinutes, null); }
  }
});

test('服务范围与路线投影', () => {
  assert.equal(inServiceArea({ lat: 40.758, lng: -73.9855 }), true);  // Times Square
  assert.equal(inServiceArea(COL), true);
  assert.equal(inServiceArea({ lat: 40.6782, lng: -73.9442 }), false); // Brooklyn
  assert.equal(inServiceArea({ lat: 40.7178, lng: -74.0431 }), false); // Jersey City
  const path = [{ lat: 40.80, lng: -73.96 }, { lat: 40.81, lng: -73.96 }];
  const total = haversine(path[0], path[1]);
  const mid = pointAlong(path, total / 2);
  const pr = projectOnPath(mid, path);
  assert.ok(Math.abs(pr.remainingM - total / 2) < 2);
  assert.ok(pr.offRouteM < 1);
});

test('六个分类：顺序固定，筛选只返回对应地点，且每类都有地点', () => {
  assert.deepEqual(INTERESTS, ['random', 'park', 'waterfront', 'architecture', 'culture', 'market']);
  const demoAll = dispatchPool({ places, settings: { ...base, interest: 'random' }, mode: 'demo', useGoogle: false, exclude: new Set() });
  for (const i of INTERESTS.filter((x) => x !== 'random')) {
    const lib = places.filter((p) => p.interests.includes(i as never));
    assert.ok(lib.length > 0, `${i} 在地点库中为空`);
    const pool = dispatchPool({ places, settings: { ...base, interest: i }, mode: 'demo', useGoogle: false, exclude: new Set() });
    assert.ok(pool.every((p) => p.interests.includes(i as never)), `${i} 混入了其他分类`);
    assert.ok(pool.length <= demoAll.length);
  }
  const name = (id: string) => places.find((p) => p.id === id)!;
  assert.ok(places.filter((p) => /Pier \d+/.test(p.name)).every((p) => p.interests.includes('waterfront')), '码头应属于河岸观景');
  assert.ok(places.find((p) => p.name.includes('Strand'))!.interests.includes('market'));
  assert.ok(places.find((p) => p.name.includes('Essex Market'))!.interests.includes('market'));
  assert.ok(!places.find((p) => p.name.includes('Riverside Church'))!.interests.includes('waterfront'));
  void name;
});

import type { DrawSettings, HistoryEntry, LatLng, Mode, Place } from './types';
import { eligibility, validSourcedPoint } from './data';
import { haversine } from './geo';
import { REGION_ANCHORS } from './regions';
import { BATCH_SIZE, DETOUR_MAX, DETOUR_MIN, MAX_ROUNDS, WALK_M_PER_MIN, WINDOWS } from './config';
import { walkingMatrix } from './google';

/*
 * 抽取流程（真实模式）：
 * 1. 条件筛选：开放状态、资料核验、已核实定位、预约/开放时间、兴趣 → 可派发池
 * 2. 距离粗筛：用直线距离（有实地入口时用入口，否则用片区粗略中心±半径）排除明显过近/过远的地点。
 *    直线距离只用来“排除”，不用来判断是否符合时长。
 * 3. 降低重复：最近去过的地点权重降低，本次已换掉的地点直接排除。
 * 4. 按权重随机取最多 10 个候选，用一次 Google RouteMatrix 请求拿到真实步行时间；
 *    落在所选档位区间内的才算合格。不够就再取 10 个，最多 3 轮。
 * 5. 在合格地点中按权重随机抽 1 个；免费优先时先在免费地点里抽。
 */

export type DrawResult =
  | { kind: 'ok'; place: Place; matrixMinutes: number | null; estimated: boolean; note?: string; requests: number }
  | { kind: 'none'; reason: string; detail: string; requests: number };

function rough(p: Place): LatLng & { radiusM: number } {
  if (p.nav.entrance) return { lat: p.nav.entrance.lat, lng: p.nav.entrance.lng, radiusM: 0 };
  // Reference points are approximate; retain a small exclusion margin.
  // Google walking time, not this estimate, still decides real eligibility.
  if (validSourcedPoint(p.nav.point)) return { lat: p.nav.point.lat, lng: p.nav.point.lng, radiusM: 100 };
  return REGION_ANCHORS[p.region.code];
}

export function roughlyInRange(origin: LatLng, p: Place, minutes: number, slack = 1) {
  const [lo, hi] = WINDOWS[minutes];
  const a = rough(p);
  if (!a) return false;
  const d = haversine(origin, a);
  const minS = (lo * WALK_M_PER_MIN) / DETOUR_MAX / slack;
  const maxS = ((hi * WALK_M_PER_MIN) / DETOUR_MIN) * slack;
  return d + a.radiusM >= minS && d - a.radiusM <= maxS;
}

function recencyWeight(p: Place, history: HistoryEntry[]) {
  const idx = history.findIndex((h) => h.placeId === p.id); // history 按时间倒序
  if (idx === -1) return 1;
  if (idx < 5) return 0.05;
  const days = (Date.now() - new Date(history[idx].at).getTime()) / 86400000;
  return days < 30 ? 0.25 : 0.7;
}

function weightedSample<T>(items: T[], weight: (t: T) => number, n: number): T[] {
  const pool = items.map((t) => ({ t, w: Math.max(weight(t), 0.0001) }));
  const out: T[] = [];
  while (out.length < n && pool.length) {
    const total = pool.reduce((s, x) => s + x.w, 0);
    let r = Math.random() * total;
    let i = 0;
    for (; i < pool.length - 1; i++) { r -= pool[i].w; if (r <= 0) break; }
    out.push(pool[i].t);
    pool.splice(i, 1);
  }
  return out;
}

export interface DrawContext {
  places: Place[];
  origin: LatLng;
  settings: DrawSettings;
  mode: Mode;
  useGoogle: boolean;      // false = 演示（无真实路线）
  exclude: Set<string>;    // 本次已换掉/已抽过的
  history: HistoryEntry[];
  /** 测试时可替换为假的矩阵函数；默认调用 Google RouteMatrix */
  matrix?: typeof walkingMatrix;
}

export function dispatchPool(ctx: Pick<DrawContext, 'places' | 'settings' | 'mode' | 'useGoogle' | 'exclude'>) {
  const mode: Mode = ctx.useGoogle ? 'real' : 'demo';
  return ctx.places.filter((p) => !ctx.exclude.has(p.id) && eligibility(p, ctx.settings, mode).ok);
}

export async function drawDestination(ctx: DrawContext): Promise<DrawResult> {
  const { settings, origin, history } = ctx;
  const pool = dispatchPool(ctx);
  if (!pool.length) {
    return {
      kind: 'none', requests: 0,
      reason: ctx.useGoogle ? '暂时没有可导航的地点' : '没有符合条件的地点',
      detail: ctx.useGoogle ? '地点定位还在核对中。可以先从哥大体验。' : '换个兴趣，或打开“包含室内场馆”。',
    };
  }
  const inRange = pool.filter((p) => roughlyInRange(origin, p, settings.minutes));
  const w = (p: Place) => recencyWeight(p, history);

  // ---------- 演示模式（无 Google）：只按片区粗估，明确不是路线计算 ----------
  if (!ctx.useGoogle) {
    let candidates = inRange;
    if (!candidates.length) return { kind: 'none', requests: 0, reason: '演示起点附近没有符合这个时长的地点', detail: '换个时长或兴趣试试。' };
    let note: string | undefined;
    if (settings.freeFirst) {
      const free = candidates.filter((p) => p.costLevel === 'free');
      if (free.length) candidates = free; else note = '附近没有免费地点，这次抽到的可能需要付费。';
    }
    const [place] = weightedSample(candidates, w, 1);
    return { kind: 'ok', place, matrixMinutes: null, estimated: true, note, requests: 0 };
  }

  // ---------- 真实模式：Google RouteMatrix 校验步行时间 ----------
  if (!inRange.length) {
    return { kind: 'none', requests: 0, reason: `附近没有大约 ${settings.minutes} 分钟步行可达的地点`, detail: '换个时长或兴趣试试。' };
  }
  const [lo, hi] = WINDOWS[settings.minutes];
  const ordered = settings.freeFirst
    ? [inRange.filter((p) => p.costLevel === 'free'), inRange.filter((p) => p.costLevel !== 'free')]
    : [inRange];
  let requests = 0;
  const tried = new Set<string>();
  for (let tier = 0; tier < ordered.length; tier++) {
    const group = ordered[tier];
    // 总请求上限：免费层最多 3 次，付费层最多再补 1 次
    for (let round = 0; round < MAX_ROUNDS && requests < MAX_ROUNDS + tier; round++) {
      const remaining = group.filter((p) => !tried.has(p.id));
      if (!remaining.length) break;
      const batch = weightedSample(remaining, w, BATCH_SIZE);
      batch.forEach((p) => tried.add(p.id));
      const results = await (ctx.matrix || walkingMatrix)(origin, batch);
      requests++;
      const fits = results.filter((r) => r.minutes != null && r.minutes >= lo && r.minutes <= hi);
      if (fits.length) {
        const [pick] = weightedSample(fits, (r) => w(r.place), 1);
        return {
          kind: 'ok', place: pick.place, matrixMinutes: pick.minutes, estimated: false, requests,
          note: tier === 1 ? '附近没有符合时长的免费地点，这次抽到的可能需要付费。' : undefined,
        };
      }
    }
  }
  return {
    kind: 'none', requests,
    reason: `没有找到步行 ${lo}–${hi} 分钟内的合适地点`,
    detail: `检查了 ${tried.size} 个候选，步行时间都不在这一档。换个时长或兴趣试试。`,
  };
}

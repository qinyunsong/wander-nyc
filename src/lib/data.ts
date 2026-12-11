import type { DrawSettings, Interest, Mode, Place, PlaceNav, SourcedPoint } from './types';
import { storage } from './storage';

export interface PlacesFile { meta: { count: number; source: string; importedAt: string; notes: string }; places: Place[] }

/** 读取地点库，并合并定位确认：data/place-overrides.json（随网站发布） < 本浏览器的核对结果 */
export async function loadPlaces(): Promise<PlacesFile> {
  const res = await fetch('data/places.json', { cache: 'no-cache' });
  if (!res.ok) throw new Error(`地点数据读取失败（HTTP ${res.status}）`);
  const file = (await res.json()) as PlacesFile;
  let published: Record<string, PlaceNav> = {};
  try {
    const r = await fetch('data/place-overrides.json', { cache: 'no-cache' });
    if (r.ok) published = ((await r.json()) as { overrides?: Record<string, PlaceNav> }).overrides || {};
  } catch { /* 文件可选 */ }
  const local = storage.getOverrides();
  file.places = file.places.map((p) => {
    // Older local Place-ID/GPS records must not accidentally discard newly
    // published reference points. Explicit point:null still revokes a point.
    return { ...p, nav: mergeNav(p.nav, published[p.id], local[p.id]) };
  });
  return file;
}

export const INTEREST_LABEL: Record<Interest, string> = {
  random: '随缘',
  park: '公园花园',
  waterfront: '河岸观景',
  architecture: '建筑街巷',
  culture: '艺术文化',
  market: '市集小店',
};

export const COST_LABEL: Record<Place['costLevel'], string> = {
  free: '含免费部分', paid: '需付费', donation: '建议捐赠/自选付费', closed: '当前关闭',
};

export function mergeNav(base: PlaceNav, published?: PlaceNav, local?: PlaceNav): PlaceNav {
  return { ...base, ...published, ...local };
}

export function validSourcedPoint(q: SourcedPoint | null | undefined): q is SourcedPoint {
  return !!q && q.verification === 'map-sourced' &&
    Number.isFinite(q.lat) && Number.isFinite(q.lng) &&
    q.lat >= 40.69 && q.lat <= 40.89 && q.lng >= -74.03 && q.lng <= -73.90 &&
    !!q.checkedAt && !!q.label && Array.isArray(q.sources) &&
    q.sources.length > 0 && q.sources.every((s) => /^https:\/\//.test(s.url));
}

export function hasReliableLocation(p: Place) {
  return !!p.nav.entrance || (p.nav.placeIdStatus === 'verified' && !!p.nav.placeId) || validSourcedPoint(p.nav.point);
}

export interface Eligibility { ok: boolean; reasons: string[] }

/**
 * 地点能否进入“随机派发”。返回不能派发的全部原因，供目录页展示。
 * - real：真实导航，必须有已核实定位
 * - demo：演示（无真实导航），不要求定位，但其余条件相同
 */
export function eligibility(p: Place, s: Partial<DrawSettings>, mode: Mode = 'real'): Eligibility {
  const reasons: string[] = [];
  if (p.operatingStatus === 'paused') reasons.push('暂停/关闭：' + (p.operatingReason || p.condition));
  if (p.operatingStatus === 'conditional') reasons.push(`条件待确认（${p.condition}）`);
  if (p.verifyStatus !== '有官方/机构资料') reasons.push('资料待补核');
  if (mode === 'real' && !hasReliableLocation(p)) reasons.push('待处理：缺少定位资料');
  if (p.needsBooking && !s.includeBooking) reasons.push('需预约/购票（设置中可开启）');
  else if (p.hasHours && !s.includeIndoor) reasons.push('有开放时间限制（设置中可开启）');
  if (s.interest && s.interest !== 'random' && !p.interests.includes(s.interest)) reasons.push('不符合所选兴趣');
  return { ok: reasons.length === 0, reasons };
}

/** 目录页用：与用户设置无关的“基础派发状态” */
export function baseStatus(p: Place): { label: string; tone: 'ok' | 'warn' | 'bad' } {
  if (p.operatingStatus === 'paused') return { label: '暂停', tone: 'bad' };
  if (p.operatingStatus === 'conditional') return { label: '条件待确认', tone: 'warn' };
  if (p.verifyStatus !== '有官方/机构资料') return { label: '资料待补核', tone: 'warn' };
  if (!hasReliableLocation(p)) return { label: '待处理：缺定位', tone: 'warn' };
  return { label: '可派发', tone: 'ok' };
}

export function displayName(p: Place) {
  return { zh: p.nameZh || p.name, en: p.nameZh ? p.nameEn : null };
}

/* Google Maps Platform 接入层。
 * 只在这里调用 Google；其余代码拿到的都是普通数据结构。
 * 用到的官方接口（2026 年当前文档）：
 *   - Maps JavaScript API：地图（maps 库）
 *   - Routes 库：Route.computeRoutes（步行路线/分步指引）、RouteMatrix.computeRouteMatrix（候选步行时间）
 *     这两个类取代了已进入 Legacy 状态的 DirectionsService / DistanceMatrixService
 *   - Places 库：Place（用 Place ID 作为路线终点）、Place.searchByText（仅“地点核对”页用来查找 Place ID）
 */
import type { LatLng, Place, RouteStep, WalkRoute } from './types';
import { getApiKey } from './config';
import { validSourcedPoint } from './data';

declare const google: any;

let loading: Promise<void> | null = null;
let authFailed = false;

export class GoogleError extends Error {
  constructor(public kind: 'nokey' | 'load' | 'auth' | 'timeout' | 'request', message: string) { super(message); }
}

/** 官方“动态库导入”引导脚本（inline bootstrap loader），原样改写为函数调用 */
function bootstrap(params: Record<string, string>) {
  /* eslint-disable */
  // prettier-ignore
  ((g: any) => { var h: any, a: any, k: any, p = "The Google Maps JavaScript API", c = "google", l = "importLibrary", q = "__ib__", m = document, b: any = window; b = b[c] || (b[c] = {}); var d = b.maps || (b.maps = {}), r = new Set(), e = new URLSearchParams(), u = () => h || (h = new Promise(async (f, n) => { await (a = m.createElement("script")); e.set("libraries", [...r] + ""); for (k in g) e.set(k.replace(/[A-Z]/g, (t: string) => "_" + t[0].toLowerCase()), g[k]); e.set("callback", c + ".maps." + q); a.src = `https://maps.${c}apis.com/maps/api/js?` + e; d[q] = f; a.onerror = () => h = n(Error(p + " could not load.")); a.nonce = (m.querySelector("script[nonce]") as any)?.nonce || ""; m.head.append(a) })); d[l] ? console.warn(p + " only loads once. Ignoring:", g) : d[l] = (f: any, ...n: any[]) => r.add(f) && u().then(() => d[l](f, ...n)) })(params);
}

export function googleConfigured() { return !!getApiKey().key; }

export function loadGoogle(timeoutMs = 15000): Promise<void> {
  const { key } = getApiKey();
  if (!key) return Promise.reject(new GoogleError('nokey', '尚未配置 Google Maps API key'));
  if (authFailed) return Promise.reject(new GoogleError('auth', 'API key 被 Google 拒绝'));
  if (loading) return loading;
  (window as any).gm_authFailure = () => { authFailed = true; window.dispatchEvent(new Event('sw-google-auth-failed')); };
  bootstrap({ key, v: 'weekly', language: 'zh-CN', region: 'US' });
  loading = new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new GoogleError('timeout', 'Google 地图加载超时')), timeoutMs);
    google.maps.importLibrary('maps')
      .then(() => { clearTimeout(timer); resolve(); })
      .catch((e: Error) => { clearTimeout(timer); reject(new GoogleError('load', e?.message || 'Google 地图脚本无法加载')); });
  });
  loading.catch(() => { loading = null; });
  return loading;
}

export function isAuthFailed() { return authFailed; }

function ll(p: any): LatLng {
  if (!p) return { lat: NaN, lng: NaN };
  const lat = typeof p.lat === 'function' ? p.lat() : p.lat;
  const lng = typeof p.lng === 'function' ? p.lng() : p.lng;
  return { lat, lng };
}

/** 实地入口 > 人工确认 Place ID > 有来源的地址/步道参考点。 */
export async function destinationFor(p: Place): Promise<any> {
  if (p.nav.entrance) return { lat: p.nav.entrance.lat, lng: p.nav.entrance.lng };
  if (p.nav.placeIdStatus === 'verified' && p.nav.placeId) {
    const { Place: GPlace } = await google.maps.importLibrary('places');
    return new GPlace({ id: p.nav.placeId });
  }
  if (validSourcedPoint(p.nav.point)) return { lat: p.nav.point.lat, lng: p.nav.point.lng };
  throw new GoogleError('request', `${p.id} 没有已核实的定位`);
}

function wrap(e: any): GoogleError {
  if (e instanceof GoogleError) return e;
  if (authFailed) return new GoogleError('auth', 'API key 被 Google 拒绝（请检查 key 限制和已启用的 API）');
  return new GoogleError('request', e?.message || String(e));
}

/** 一次请求：1 个起点 × N 个候选的步行时间（Google RouteMatrix） */
export async function walkingMatrix(origin: LatLng, places: Place[]): Promise<Array<{ place: Place; minutes: number | null; meters: number | null }>> {
  try {
    await loadGoogle();
    const { RouteMatrix } = await google.maps.importLibrary('routes');
    const destinations = await Promise.all(places.map(destinationFor));
    const { matrix } = await RouteMatrix.computeRouteMatrix({
      origins: [origin],
      destinations,
      travelMode: 'WALKING',
      fields: ['durationMillis', 'distanceMeters', 'condition'],
    });
    const items: any[] = matrix?.rows?.[0]?.items || [];
    return places.map((place, i) => {
      const it = items[i];
      const ok = it && !it.error && (it.condition === undefined || it.condition === 'ROUTE_EXISTS') && it.durationMillis != null;
      return { place, minutes: ok ? it.durationMillis / 60000 : null, meters: ok ? it.distanceMeters ?? null : null };
    });
  } catch (e) { throw wrap(e); }
}

/** 完整步行路线 + 分步指引（Google Route.computeRoutes） */
export async function walkingRoute(origin: LatLng, place: Place): Promise<WalkRoute> {
  try {
    await loadGoogle();
    const { Route } = await google.maps.importLibrary('routes');
    const { routes } = await Route.computeRoutes({
      origin,
      destination: await destinationFor(place),
      travelMode: 'WALKING',
      language: 'zh-CN',
      region: 'us',
      polylineQuality: 'HIGH_QUALITY',
      fields: ['path', 'legs', 'distanceMeters', 'durationMillis', 'warnings', 'viewport'],
    });
    const r = routes?.[0];
    if (!r) throw new GoogleError('request', 'Google 没有找到步行路线');
    const path: LatLng[] = (r.path || []).map(ll);
    const steps: RouteStep[] = [];
    for (const leg of r.legs || []) {
      for (const s of leg.steps || []) {
        steps.push({
          text: s.instructions || '继续前行',
          maneuver: s.maneuver,
          distanceM: s.distanceMeters || 0,
          path: (s.path || []).map(ll),
        });
      }
    }
    return {
      path,
      distanceM: r.distanceMeters ?? 0,
      durationMin: (r.durationMillis ?? 0) / 60000,
      warnings: r.warnings || [],
      steps,
      end: path[path.length - 1],
    };
  } catch (e) { throw wrap(e); }
}

/** 地点核对页：按名称+地址查 Place ID。结果里的名称/地址只在页面上临时显示，不保存（只有 Place ID 允许长期保存）。 */
export async function searchPlaceCandidates(p: Place) {
  try {
    await loadGoogle();
    const { Place: GPlace } = await google.maps.importLibrary('places');
    const textQuery = `${p.nameEn || p.name} ${p.address.replace(/[一-鿿，；。、]+/g, ' ')} Manhattan, New York`;
    const { places } = await GPlace.searchByText({
      textQuery,
      fields: ['id', 'displayName', 'formattedAddress', 'location'],
      locationRestriction: { south: 40.68, west: -74.05, north: 40.89, east: -73.9 },
      maxResultCount: 3,
      language: 'en',
      region: 'us',
    });
    return (places || []).map((g: any) => ({ id: g.id as string, name: g.displayName as string, address: g.formattedAddress as string, location: ll(g.location) }));
  } catch (e) { throw wrap(e); }
}

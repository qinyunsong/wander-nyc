import type { LatLng } from './types';

const R = 6371000;
const rad = (d: number) => (d * Math.PI) / 180;

export function haversine(a: LatLng, b: LatLng): number {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

/** 局部平面投影（米），曼哈顿范围内误差可忽略 */
function toXY(p: LatLng, ref: LatLng) {
  return { x: rad(p.lng - ref.lng) * R * Math.cos(rad(ref.lat)), y: rad(p.lat - ref.lat) * R };
}

/** 点到线段距离（米）及线段上的投影比例 t */
export function pointToSegment(p: LatLng, a: LatLng, b: LatLng) {
  const P = toXY(p, a), B = toXY(b, a);
  const len2 = B.x * B.x + B.y * B.y;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, (P.x * B.x + P.y * B.y) / len2));
  const dx = P.x - t * B.x, dy = P.y - t * B.y;
  return { dist: Math.sqrt(dx * dx + dy * dy), t };
}

export function pathLength(path: LatLng[]): number {
  let s = 0;
  for (let i = 1; i < path.length; i++) s += haversine(path[i - 1], path[i]);
  return s;
}

/** 把用户位置投影到路线上：返回离路线的距离、沿线剩余距离、在路线上的累计距离 */
export function projectOnPath(p: LatLng, path: LatLng[]) {
  if (path.length < 2) return { offRouteM: path[0] ? haversine(p, path[0]) : 0, remainingM: 0, alongM: 0 };
  const segLens: number[] = [];
  let total = 0;
  for (let i = 1; i < path.length; i++) { const l = haversine(path[i - 1], path[i]); segLens.push(l); total += l; }
  let best = { dist: Infinity, i: 0, t: 0 };
  for (let i = 1; i < path.length; i++) {
    const r = pointToSegment(p, path[i - 1], path[i]);
    if (r.dist < best.dist) best = { dist: r.dist, i: i - 1, t: r.t };
  }
  let along = 0;
  for (let k = 0; k < best.i; k++) along += segLens[k];
  along += segLens[best.i] * best.t;
  return { offRouteM: best.dist, remainingM: Math.max(0, total - along), alongM: along };
}

/** 沿路线前进 meters 后的位置（演示“模拟前进”用） */
export function pointAlong(path: LatLng[], meters: number): LatLng {
  let left = meters;
  for (let i = 1; i < path.length; i++) {
    const l = haversine(path[i - 1], path[i]);
    if (left <= l) {
      const t = l === 0 ? 0 : left / l;
      return { lat: path[i - 1].lat + (path[i].lat - path[i - 1].lat) * t, lng: path[i - 1].lng + (path[i].lng - path[i - 1].lng) * t };
    }
    left -= l;
  }
  return path[path.length - 1];
}

/**
 * 曼哈顿岛服务范围：人工勾画的近似轮廓（约 20 个顶点），只用于判断“是否在服务范围内”，
 * 允许约 600 米的缓冲。不用于任何地点定位。
 */
const MANHATTAN: LatLng[] = [
  [40.7003, -74.0189], [40.7065, -74.0005], [40.7100, -73.9780], [40.7280, -73.9710],
  [40.7420, -73.9715], [40.7580, -73.9590], [40.7760, -73.9420], [40.7960, -73.9280],
  [40.8090, -73.9330], [40.8350, -73.9340], [40.8560, -73.9200], [40.8730, -73.9100],
  [40.8790, -73.9250], [40.8720, -73.9340], [40.8530, -73.9480], [40.8260, -73.9580],
  [40.8000, -73.9720], [40.7720, -73.9940], [40.7500, -74.0100], [40.7280, -74.0140],
  [40.7100, -74.0190],
].map(([lat, lng]) => ({ lat, lng }));

function inPolygon(p: LatLng, poly: LatLng[]) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a.lat > p.lat) !== (b.lat > p.lat) && p.lng < ((b.lng - a.lng) * (p.lat - a.lat)) / (b.lat - a.lat) + a.lng) inside = !inside;
  }
  return inside;
}

export function inServiceArea(p: LatLng, bufferM = 600): boolean {
  if (inPolygon(p, MANHATTAN)) return true;
  for (let i = 0; i < MANHATTAN.length; i++) {
    const a = MANHATTAN[i], b = MANHATTAN[(i + 1) % MANHATTAN.length];
    if (pointToSegment(p, a, b).dist <= bufferM) return true;
  }
  return false;
}

import { useEffect, useRef, useState } from 'react';
import type { LatLng, Origin } from '../lib/types';
import { loadGoogle } from '../lib/google';
import { getMapId } from '../lib/config';

declare const google: any;

/**
 * Google 地图（地图、路线线条的几何数据都来自 Google）。
 * 我们自己画的只有：用户位置点、精度圈、“?” 神秘终点标记。
 * - 未配置 Map ID 时，用样式隐藏兴趣点（POI）文字标签，减少剧透；道路、公交、街名保持可见。
 * - 不在地图左下/右下放任何控件，避免遮挡 Google 标识和署名。
 */
const HIDE_POI_LABELS = [
  { featureType: 'poi', elementType: 'labels', stylers: [{ visibility: 'off' }] },
  { featureType: 'poi.business', stylers: [{ visibility: 'off' }] },
];

function makeHtmlMarker(OverlayView: any) {
  return class HtmlMarker extends OverlayView {
    pos: LatLng; div: HTMLDivElement;
    constructor(pos: LatLng, html: string, cls: string) {
      super();
      this.pos = pos;
      this.div = document.createElement('div');
      this.div.className = `hm ${cls}`;
      this.div.innerHTML = html;
    }
    onAdd() { (this as any).getPanes().overlayMouseTarget.appendChild(this.div); }
    draw() {
      const proj = (this as any).getProjection();
      if (!proj) return;
      const p = proj.fromLatLngToDivPixel(new google.maps.LatLng(this.pos.lat, this.pos.lng));
      if (p) { this.div.style.left = `${p.x}px`; this.div.style.top = `${p.y}px`; }
    }
    onRemove() { this.div.remove(); }
    setPos(pos: LatLng) { this.pos = pos; this.draw(); }
  };
}

export function MapView({ path, user, dest, startLabel, onError }: {
  path: LatLng[] | null;
  user: Origin | null;
  dest: LatLng | null;
  startLabel?: string;
  onError: (msg: string) => void;
}) {
  const el = useRef<HTMLDivElement>(null);
  const g = useRef<any>({});
  const [ready, setReady] = useState(false);
  const [follow, setFollow] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        await loadGoogle();
        const lib = await google.maps.importLibrary('maps');
        if (cancelled || !el.current) return;
        const mapId = getMapId();
        const map = new lib.Map(el.current, {
          center: user || dest || { lat: 40.7831, lng: -73.9712 },
          zoom: 15,
          disableDefaultUI: true,
          zoomControl: true,
          clickableIcons: false,
          gestureHandling: 'greedy',
          ...(mapId ? { mapId } : { styles: HIDE_POI_LABELS }),
        });
        map.addListener('dragstart', () => setFollow(false));
        g.current = { map, lib, HtmlMarker: makeHtmlMarker(lib.OverlayView || google.maps.OverlayView) };
        setReady(true);
      } catch (e) {
        if (!cancelled) onError((e as Error).message || '地图加载失败');
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 路线（Google 提供的路径几何）
  useEffect(() => {
    if (!ready) return;
    const { map, lib } = g.current;
    g.current.lines?.forEach((l: any) => l.setMap(null));
    if (!path?.length) return;
    const outline = new lib.Polyline({ path, strokeColor: '#ffffff', strokeOpacity: 1, strokeWeight: 9, map, zIndex: 1 });
    const line = new lib.Polyline({ path, strokeColor: '#2E4263', strokeOpacity: 1, strokeWeight: 5, map, zIndex: 2 });
    g.current.lines = [outline, line];
    const b = new google.maps.LatLngBounds();
    path.forEach((p) => b.extend(p));
    if (user) b.extend(user);
    map.fitBounds(b, { top: 60, bottom: 40, left: 30, right: 30 });
  }, [ready, path]);

  // 终点：只显示“?”，不显示名称
  useEffect(() => {
    if (!ready) return;
    const { map, HtmlMarker } = g.current;
    g.current.dest?.setMap(null);
    if (!dest) return;
    const m = new HtmlMarker(dest, '<span>?</span>', 'hm-dest');
    m.setMap(map);
    g.current.dest = m;
  }, [ready, dest]);

  // 用户位置 + 精度圈（精度圈直观展示定位误差）
  useEffect(() => {
    if (!ready || !user) return;
    const { map, lib, HtmlMarker } = g.current;
    if (!g.current.me) {
      g.current.me = new HtmlMarker(user, startLabel ? `<span></span><em>${startLabel}</em>` : '<span></span>', user.source === 'demo' ? 'hm-me demo' : 'hm-me');
      g.current.me.setMap(map);
      g.current.acc = new lib.Circle({ map, center: user, radius: user.accuracy || 0, strokeOpacity: 0, fillColor: '#2f7cf6', fillOpacity: 0.12, clickable: false });
    } else {
      g.current.me.setPos(user);
      g.current.acc.setCenter(user);
      g.current.acc.setRadius(user.accuracy || 0);
    }
    if (follow) map.panTo(user);
  }, [ready, user, follow, startLabel]);

  return (
    <div className="map-wrap">
      <div ref={el} className="map" role="region" aria-label="Google 地图与步行路线" />
      {!ready && <div className="map-loading">正在加载 Google 地图…</div>}
      {ready && user && (
        <button className={`map-btn ${follow ? 'on' : ''}`} onClick={() => { setFollow(true); g.current.map.panTo(user); g.current.map.setZoom(17); }} aria-label="回到我的位置">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 8a4 4 0 100 8 4 4 0 000-8zm9 3h-2.06A7 7 0 0013 5.06V3h-2v2.06A7 7 0 005.06 11H3v2h2.06A7 7 0 0011 18.94V21h2v-2.06A7 7 0 0018.94 13H21z" /></svg>
        </button>
      )}
    </div>
  );
}

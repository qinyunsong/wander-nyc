// 测试专用：模拟 Google Maps JS 的最小接口，只用于自动化测试，不随网站发布。
(function () {
  const params = new URLSearchParams(document.currentScript ? document.currentScript.src.split('?')[1] : '');
  const MODE = window.__FAKE_MODE || 'ok';
  function LatLng(lat, lng) { this._lat = lat; this._lng = lng; }
  LatLng.prototype.lat = function () { return this._lat; };
  LatLng.prototype.lng = function () { return this._lng; };
  function Map(el, opts) { this.el = el; el.style.background = '#cfe3d4'; el.innerHTML = '<div style="position:absolute;bottom:4px;left:6px;font:12px Arial;color:#333">[测试替身地图] Google</div>'; this.opts = opts; }
  Map.prototype.addListener = function () {}; Map.prototype.fitBounds = function () {}; Map.prototype.panTo = function () {}; Map.prototype.setZoom = function () {};
  function OverlayView() {}
  OverlayView.prototype.setMap = function (m) { if (m) { this.map = m; this.onAdd && this.onAdd(); } else { this.onRemove && this.onRemove(); } };
  OverlayView.prototype.getPanes = function () { return { overlayMouseTarget: this.map.el }; };
  OverlayView.prototype.getProjection = function () { return { fromLatLngToDivPixel: () => ({ x: 120, y: 90 }) }; };
  function Polyline(o) { this.o = o; } Polyline.prototype.setMap = function () {};
  function Circle(o) {} Circle.prototype.setCenter = function () {}; Circle.prototype.setRadius = function () {};
  function LatLngBounds() {} LatLngBounds.prototype.extend = function () {};
  function Place(o) { this.id = o.id; }
  Place.searchByText = async () => ({ places: [{ id: 'ChIJ_TEST', displayName: 'Test Place', formattedAddress: '1 Test St, New York, NY', location: new LatLng(40.8, -73.96) }] });
  const dest = () => window.__FAKE_DEST || { lat: 40.8035, lng: -73.9585 };
  const RouteMatrix = { computeRouteMatrix: async (req) => {
    window.__matrixCalls = (window.__matrixCalls || 0) + 1;
    window.__matrixElements = (window.__matrixElements || 0) + req.destinations.length;
    const min = window.__FAKE_MINUTES ?? 28;
    return { matrix: { rows: [{ items: req.destinations.map(() => ({ condition: 'ROUTE_EXISTS', durationMillis: min * 60000, distanceMeters: min * 80 })) }] } };
  } };
  const Route = { computeRoutes: async (req) => {
    window.__routeCalls = (window.__routeCalls || 0) + 1;
    if (window.__FAKE_ROUTE_FAIL) throw new Error('Routes 服务暂时不可用（测试）');
    const o = req.origin, d = dest();
    const mid = { lat: o.lat, lng: d.lng };
    return { routes: [{ path: [o, mid, d], distanceMeters: 1900, durationMillis: 24 * 60000, warnings: ['步行路线仅供参考（测试警告）'],
      legs: [{ steps: [
        { instructions: '沿 Broadway 向南走', maneuver: 'DEPART', distanceMeters: 900, path: [o, mid] },
        { instructions: '左转进入 W 110th St', maneuver: 'TURN_LEFT', distanceMeters: 1000, path: [mid, d] },
      ] }] }] };
  } };
  window.google = window.google || {}; const gm = window.google.maps = window.google.maps || {};
  Object.assign(gm, { LatLng, LatLngBounds, OverlayView, importLibrary: async (n) => {
    if (n === 'maps') return { Map, Polyline, Circle, OverlayView };
    if (n === 'routes') return { Route, RouteMatrix };
    if (n === 'places') return { Place };
    return {};
  } });
  setTimeout(() => gm.__ib__ && gm.__ib__(), 10);
})();

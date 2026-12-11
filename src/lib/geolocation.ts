import type { Origin } from './types';

export type GeoState =
  | { status: 'idle' }
  | { status: 'requesting' }
  | { status: 'ok'; pos: Origin; at: number }
  | { status: 'error'; code: 'denied' | 'unavailable' | 'timeout' | 'insecure' | 'unsupported'; message: string };

export const GEO_HELP: Record<string, string> = {
  denied: '定位权限被拒绝。请在浏览器的网站设置里允许“位置”后重试（iPhone 还需在 设置 › 隐私与安全性 › 定位服务 中开启）。',
  unavailable: '暂时拿不到位置，到室外或窗边再试。',
  timeout: '暂时没收到位置。请确认浏览器和系统已允许定位，再点重试。',
  insecure: '定位需要 https 网址。',
  unsupported: '当前浏览器或环境不支持定位。',
};

function toError(e: GeolocationPositionError): GeoState {
  const code = e.code === 1 ? 'denied' : e.code === 3 ? 'timeout' : 'unavailable';
  return { status: 'error', code, message: GEO_HELP[code] };
}

export function preflight(): GeoState | null {
  if (!window.isSecureContext) return { status: 'error', code: 'insecure', message: GEO_HELP.insecure };
  if (!('geolocation' in navigator)) return { status: 'error', code: 'unsupported', message: GEO_HELP.unsupported };
  return null;
}

export const GEO_DEADLINE_MS = 15000;

/** 单次定位。原生 timeout 不包含等待授权的时间，因此另外设置应用期限。
 * getCurrentPosition 无取消接口：取消/超时后忽略迟到回调，不冒充成功定位。
 */
export function getPosition({ signal }: { signal?: AbortSignal } = {}): Promise<GeoState> {
  if (signal?.aborted) return Promise.resolve({ status: 'idle' });
  const pre = preflight();
  if (pre) return Promise.resolve(pre);
  return new Promise((resolve) => {
    let settled = false;
    const deadline = Date.now() + GEO_DEADLINE_MS;
    const timeoutState: GeoState = { status: 'error', code: 'timeout', message: GEO_HELP.timeout };
    const finish = (state: GeoState) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', cancel);
      document.removeEventListener('visibilitychange', checkDeadline);
      resolve(state);
    };
    const cancel = () => finish({ status: 'idle' });
    const checkDeadline = () => { if (Date.now() >= deadline) finish(timeoutState); };
    const timer = setTimeout(() => finish(timeoutState), GEO_DEADLINE_MS);
    signal?.addEventListener('abort', cancel, { once: true });
    // 手机切后台会暂停计时器；返回页面时立即检查真实经过时间。
    document.addEventListener('visibilitychange', checkDeadline);
    try {
      navigator.geolocation.getCurrentPosition(
        (p) => finish(Date.now() >= deadline ? timeoutState : { status: 'ok', at: Date.now(), pos: { lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy, source: 'gps' } }),
        (e) => finish(toError(e)),
        { enableHighAccuracy: true, timeout: GEO_DEADLINE_MS, maximumAge: 30000 },
      );
    } catch {
      finish({ status: 'error', code: 'unavailable', message: GEO_HELP.unavailable });
    }
  });
}

/** 持续定位：页面保持打开时更新；返回取消函数。不承诺后台/锁屏定位。 */
export function watchPosition(onPos: (o: Origin) => void, onErr: (s: GeoState) => void): () => void {
  const pre = preflight();
  if (pre) { onErr(pre); return () => {}; }
  let id: number | null = null;
  try {
    id = navigator.geolocation.watchPosition(
      (p) => onPos({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy, source: 'gps' }),
      (e) => onErr(toError(e)),
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 5000 },
    );
  } catch { onErr({ status: 'error', code: 'unsupported', message: GEO_HELP.unsupported }); }
  return () => { if (id != null) navigator.geolocation.clearWatch(id); };
}

export async function permissionState(): Promise<'granted' | 'denied' | 'prompt' | 'unknown'> {
  try {
    const r = await (navigator as any).permissions?.query({ name: 'geolocation' });
    return r?.state || 'unknown';
  } catch { return 'unknown'; }
}

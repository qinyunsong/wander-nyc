export function fmtDistance(m: number) {
  if (!isFinite(m)) return '—';
  if (m < 1000) return `${Math.round(m / 10) * 10} 米`;
  return `${(m / 1000).toFixed(m < 10000 ? 1 : 0)} 公里`;
}

export function fmtMinutes(min: number) {
  if (!isFinite(min)) return '—';
  if (min < 1) return '不到 1 分钟';
  return `${Math.round(min)} 分钟`;
}

export function fmtDate(iso: string) {
  try {
    return new Date(iso).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'America/New_York' });
  } catch { return iso; }
}

export function nyHour(): number {
  try {
    return Number(new Intl.DateTimeFormat('en-US', { hour: 'numeric', hour12: false, timeZone: 'America/New_York' }).format(new Date())) % 24;
  } catch { return new Date().getHours(); }
}

export const reducedMotion = () => {
  try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
};

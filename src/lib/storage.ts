import type { DrawSettings, HistoryEntry, PlaceNav } from './types';

// 所有数据只存在当前浏览器（localStorage），不跨设备同步。任何读写都可能失败（隐私模式等），一律容错。
const K = {
  history: 'sw.history.v1',
  favorites: 'sw.favorites.v1',
  settings: 'sw.settings.v1',
  overrides: 'sw.navOverrides.v1',
  devKey: 'sw.devApiKey',
};

function read<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : fallback;
  } catch { return fallback; }
}
function write(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
}

export const storage = {
  getHistory: () => read<HistoryEntry[]>(K.history, []),
  setHistory: (h: HistoryEntry[]) => write(K.history, h.slice(0, 500)),
  getFavorites: () => read<string[]>(K.favorites, []),
  setFavorites: (f: string[]) => write(K.favorites, f),
  getSettings: () => read<Partial<DrawSettings> | null>(K.settings, null),
  setSettings: (s: DrawSettings) => write(K.settings, s),
  /** 地点核对页在本浏览器保存的定位确认（Place ID / 实地入口），会覆盖 data/place-overrides.json */
  getOverrides: () => read<Record<string, PlaceNav>>(K.overrides, {}),
  setOverrides: (o: Record<string, PlaceNav>) => write(K.overrides, o),
  getDevKey: () => { try { return localStorage.getItem(K.devKey) || ''; } catch { return ''; } },
  setDevKey: (k: string) => { try { k ? localStorage.setItem(K.devKey, k) : localStorage.removeItem(K.devKey); return true; } catch { return false; } },
  clearUserData: () => { try { [K.history, K.favorites, K.settings].forEach((k) => localStorage.removeItem(k)); } catch { /* ignore */ } },
};

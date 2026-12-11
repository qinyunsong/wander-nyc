import { storage } from './storage';

declare global {
  interface Window {
    SURPRISE_WALK_CONFIG?: { GOOGLE_MAPS_API_KEY?: string; GOOGLE_MAP_ID?: string };
  }
}

/** API key 来源：public/config.js（部署时填写）> 本浏览器临时填写（仅供测试，存在 localStorage） */
export function getApiKey(): { key: string; source: 'config' | 'browser' | 'none' } {
  const fromConfig = window.SURPRISE_WALK_CONFIG?.GOOGLE_MAPS_API_KEY?.trim();
  if (fromConfig) return { key: fromConfig, source: 'config' };
  const dev = storage.getDevKey().trim();
  if (dev) return { key: dev, source: 'browser' };
  return { key: '', source: 'none' };
}

export function getMapId(): string | undefined {
  return window.SURPRISE_WALK_CONFIG?.GOOGLE_MAP_ID?.trim() || undefined;
}

/** 时长档位 → 可接受的 Google 步行分钟区间（单程） */
export const WINDOWS: Record<number, [number, number]> = {
  15: [10, 20],
  30: [23, 37],
  45: [38, 52],
  60: [53, 67],
};

/** 粗筛参数：步行速度约 80 米/分钟；曼哈顿实际路线比直线长约 1.15–1.6 倍 */
export const WALK_M_PER_MIN = 80;
export const DETOUR_MIN = 1.15;
export const DETOUR_MAX = 1.6;
/** 每轮最多请求 10 个候选的步行时间，最多 3 轮 → 单次抽取最多 30 个矩阵元素 + 1 条完整路线 */
export const BATCH_SIZE = 10;
export const MAX_ROUNDS = 3;

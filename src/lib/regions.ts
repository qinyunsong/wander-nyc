import type { LatLng } from './types';

/**
 * 16 个片区的“粗略中心 + 覆盖半径”，由开发者按常识人工估计。
 *
 * 用途只有一个：在请求 Google 步行路线之前，先粗筛“可能在时长范围内”的片区，
 * 以减少路线请求数量。它们不是任何地点的坐标，不会显示在地图上，也不用于导航或到达判断。
 * 真正的步行时间一律以 Google RouteMatrix / Route 的结果为准。
 */
export const REGION_ANCHORS: Record<string, LatLng & { radiusM: number }> = {
  '01': { lat: 40.7060, lng: -74.0110, radiusM: 900 },
  '02': { lat: 40.7160, lng: -74.0130, radiusM: 1000 },
  '03': { lat: 40.7235, lng: -73.9990, radiusM: 700 },
  '04': { lat: 40.7165, lng: -73.9915, radiusM: 900 },
  '05': { lat: 40.7275, lng: -73.9850, radiusM: 800 },
  '06': { lat: 40.7340, lng: -74.0030, radiusM: 900 },
  '07': { lat: 40.7460, lng: -74.0050, radiusM: 1300 },
  '08': { lat: 40.7400, lng: -73.9890, radiusM: 900 },
  '09': { lat: 40.7600, lng: -73.9870, radiusM: 1400 },
  '10': { lat: 40.7550, lng: -73.9730, radiusM: 1200 },
  '11': { lat: 40.7820, lng: -73.9655, radiusM: 2600 },
  '12': { lat: 40.7880, lng: -73.9760, radiusM: 1800 },
  '13': { lat: 40.7760, lng: -73.9600, radiusM: 1500 },
  '14': { lat: 40.8075, lng: -73.9620, radiusM: 900 },
  '15': { lat: 40.8160, lng: -73.9450, radiusM: 1800 },
  '16': { lat: 40.8510, lng: -73.9360, radiusM: 3200 },
};

/** 哥大演示起点：Broadway 与 W 116th St 校门附近（近似坐标，仅用于演示模式） */
export const COLUMBIA_DEMO_ORIGIN = { lat: 40.80806, lng: -73.96412, label: 'Columbia · Broadway & W 116th St（演示起点，近似）' };

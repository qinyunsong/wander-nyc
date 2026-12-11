export type Interest = 'random' | 'park' | 'waterfront' | 'architecture' | 'culture' | 'market';
export const INTERESTS: Interest[] = ['random', 'park', 'waterfront', 'architecture', 'culture', 'market'];
export type Minutes = 15 | 30 | 45 | 60;
export type Mode = 'real' | 'demo';

export interface LatLng { lat: number; lng: number }

export interface Entrance extends LatLng {
  accuracy?: number;
  recordedAt: string;
  source: 'field-gps';
}

export interface PlaceNav {
  placeId: string | null;
  placeIdStatus: 'none' | 'verified';
  verifiedAt?: string;
  entrance: Entrance | null;
  point?: SourcedPoint | null;
}

/** Published map/address reference, never presented as field GPS or a Google Place ID. */
export interface SourcedPoint extends LatLng {
  kind: 'address' | 'intersection' | 'landmark' | 'landmark-path';
  label: string;
  note: string;
  checkedAt: string;
  verification: 'map-sourced';
  sources: Array<{ name: string; url: string }>;
  method: string;
}

export interface Place {
  id: string;
  region: { code: string; name: string };
  name: string;
  nameZh: string | null;
  nameEn: string | null;
  category: string;
  address: string;
  highlight: string;
  cost: string;
  condition: string;
  notes: string;
  mapSearchUrl: string | null;
  sourceUrl: string | null;
  verifyStatus: string;
  entranceStatus: string;
  compiledAt: string;
  interests: Exclude<Interest, 'random'>[];
  costLevel: 'free' | 'paid' | 'donation' | 'closed';
  needsBooking: boolean;
  hasHours: boolean;
  operatingStatus: 'active' | 'conditional' | 'paused';
  operatingReason: string | null;
  hint: string;
  nav: PlaceNav;
  image: null | { url: string; credit: string; license: string };
}

export interface DrawSettings {
  minutes: Minutes;
  interest: Interest;
  freeFirst: boolean;
  includeIndoor: boolean;   // 有开放时间限制的场馆
  includeBooking: boolean;  // 需预约/购票的体验
}

export interface Origin extends LatLng {
  accuracy?: number;
  source: 'gps' | 'demo';
}

export interface RouteStep {
  text: string;
  maneuver?: string;
  distanceM: number;
  path: LatLng[];
}

export interface WalkRoute {
  path: LatLng[];
  distanceM: number;
  durationMin: number;
  warnings: string[];
  steps: RouteStep[];
  end: LatLng;
}

export type HistoryStatus = 'arrived' | 'revealed_early' | 'ended';

export interface HistoryEntry {
  key: string;            // 唯一记录 id
  placeId: string;        // 我们的地点 ID，如 MH001
  at: string;
  mode: Mode;
  minutes: Minutes;
  routeMinutes?: number;  // Google 路线给出的步行分钟；演示粗估时为空
  status: HistoryStatus;
  rating?: 'like' | 'meh';
}

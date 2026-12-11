import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { Place, PlaceNav, DrawSettings } from '../src/lib/types';
import { hasReliableLocation, eligibility, mergeNav, validSourcedPoint, loadPlaces } from '../src/lib/data';
import { destinationFor } from '../src/lib/google';
import { roughlyInRange, drawDestination } from '../src/lib/picker';
import { COLUMBIA_DEMO_ORIGIN } from '../src/lib/regions';

const raw: Place[] = JSON.parse(readFileSync(new URL('../public/data/places.json', import.meta.url), 'utf8')).places;
const overrides: Record<string, PlaceNav> = JSON.parse(readFileSync(new URL('../public/data/place-overrides.json', import.meta.url), 'utf8')).overrides;
const places = raw.map((p) => ({ ...p, nav: mergeNav(p.nav, overrides[p.id]) }));
const all: DrawSettings = { minutes: 30, interest: 'random', freeFirst: false, includeIndoor: true, includeBooking: true };

test('216 published locations retain original records and explicit source/quality metadata', () => {
  assert.deepEqual(Object.keys(overrides), raw.map((p) => p.id));
  for (const p of places) {
    assert.ok(hasReliableLocation(p), p.id);
    assert.ok(validSourcedPoint(p.nav.point), p.id);
    assert.equal(p.nav.entrance, null, 'Map sources must never become field GPS');
    assert.equal(p.nav.placeId, null, 'No synthetic Google Place IDs');
    assert.ok(p.nav.point!.note && p.nav.point!.method && p.nav.point!.sources.length);
    assert.deepEqual({ ...p, nav: raw.find((r) => r.id === p.id)!.nav }, raw.find((r) => r.id === p.id));
  }
});

test('Published coordinates remove only the missing-location condition', () => {
  for (let i = 0; i < places.length; i++) {
    for (const interest of ['random', 'park', 'waterfront', 'architecture', 'culture', 'market'] as const) {
      for (const includeIndoor of [true, false]) for (const includeBooking of [true, false]) {
        const settings = { ...all, interest, includeIndoor, includeBooking };
        assert.deepEqual(eligibility(places[i], settings, 'real'), eligibility(raw[i], settings, 'demo'), places[i].id);
      }
    }
  }
  assert.ok(places.some((p) => eligibility(p, all, 'real').ok));
  assert.ok(places.some((p) => !eligibility(p, all, 'real').ok));
});

test('Destination resolution prefers field GPS, then confirmed Place ID, then sourced coordinates', async () => {
  const p = places[0];
  assert.deepEqual(await destinationFor(p), { lat: p.nav.point!.lat, lng: p.nav.point!.lng });
  const gps = { lat: 40.704, lng: -74.014, source: 'field-gps' as const, recordedAt: '2026-11-18' };
  assert.deepEqual(await destinationFor({ ...p, nav: { ...p.nav, entrance: gps } }), { lat: gps.lat, lng: gps.lng });
  const before = (globalThis as any).google;
  (globalThis as any).google = { maps: { importLibrary: async () => ({ Place: class { constructor(public options: unknown) {} } }) } };
  try {
    const target = await destinationFor({ ...p, nav: { ...p.nav, placeId: 'CONFIRMED_TEST', placeIdStatus: 'verified' } });
    assert.deepEqual(target.options, { id: 'CONFIRMED_TEST' });
    assert.deepEqual(await destinationFor({ ...p, nav: { ...p.nav, placeId: 'UNCONFIRMED', placeIdStatus: 'none' } }), { lat: p.nav.point!.lat, lng: p.nav.point!.lng });
  } finally { (globalThis as any).google = before; }
});

test('Reject invalid/unsourced coordinates; explicit revocation clears published location', async () => {
  const p = places[0];
  for (const point of [{ ...p.nav.point!, lat: NaN }, { ...p.nav.point!, lat: 0 }, { ...p.nav.point!, sources: [] }]) {
    const bad = { ...p, nav: { ...p.nav, point } };
    assert.equal(hasReliableLocation(bad), false);
    await assert.rejects(destinationFor(bad));
  }
  const empty: PlaceNav = { placeId: null, placeIdStatus: 'none', entrance: null };
  assert.ok(mergeNav(empty, p.nav, empty).point, 'legacy local records preserve published reference');
  assert.equal(mergeNav(empty, p.nav, { ...empty, point: null }).point, null);
});

test('loadPlaces actually loads published point records and merges old local overrides', async () => {
  const oldFetch = globalThis.fetch; const oldStorage = (globalThis as any).localStorage;
  (globalThis as any).localStorage = { getItem: (k: string) => k === 'sw.navOverrides.v1' ? JSON.stringify({ MH001: raw[0].nav }) : null };
  globalThis.fetch = (async (u: string) => new Response(JSON.stringify(u.includes('place-overrides') ? { overrides } : { meta: { count: 216 }, places: raw }))) as typeof fetch;
  try {
    const loaded = await loadPlaces();
    assert.equal(loaded.places.filter(hasReliableLocation).length, 216);
  } finally { globalThis.fetch = oldFetch; (globalThis as any).localStorage = oldStorage; }
});

test('Coordinate-based range filtering still requires Google matrix time acceptance in all four bands', async () => {
  for (const minutes of [15, 30, 45, 60] as const) {
    const near = places.filter((p) => eligibility(p, all, 'real').ok && roughlyInRange(COLUMBIA_DEMO_ORIGIN, p, minutes));
    assert.ok(near.length > 0, String(minutes));
    const seen: Place[] = [];
    const result = await drawDestination({ places, origin: COLUMBIA_DEMO_ORIGIN, settings: { ...all, minutes }, mode: 'real', useGoogle: true, exclude: new Set(), history: [],
      matrix: async (_origin, batch) => { seen.push(...batch); return batch.map((place) => ({ place, minutes: 300, meters: 20000 })); } });
    assert.equal(result.kind, 'none', 'Coordinates alone must not bypass walking duration');
    assert.ok(seen.length > 0);
    assert.ok(seen.every((p) => p.nav.point && hasReliableLocation(p)));
  }
});

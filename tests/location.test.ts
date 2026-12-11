import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { createElement, act } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from '../src/App';
import { getPosition } from '../src/lib/geolocation';

const places = JSON.parse(readFileSync(new URL('../public/data/places.json', import.meta.url), 'utf8'));

function browser(t: any, hash = '#setup', getCurrentPosition: any = () => {}) {
  const dom = new JSDOM('<div id="root"></div>', { url: 'https://example.test/' + hash });
  const w = dom.window;
  Object.defineProperty(w, 'isSecureContext', { value: true, configurable: true });
  Object.defineProperty(w.navigator, 'geolocation', { value: { getCurrentPosition }, configurable: true });
  w.scrollTo = () => {};
  const globals: Record<string, any> = {
    window: w, document: w.document, navigator: w.navigator, location: w.location,
    localStorage: w.localStorage, IS_REACT_ACT_ENVIRONMENT: true,
    fetch: async (url: string) => ({ ok: true, json: async () => url.includes('overrides') ? { overrides: {} } : structuredClone(places) }),
  };
  const previous = new Map<string, PropertyDescriptor | undefined>();
  for (const [k, v] of Object.entries(globals)) {
    previous.set(k, Object.getOwnPropertyDescriptor(globalThis, k));
    Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });
  }
  let root: ReturnType<typeof createRoot> | null = null;
  t.after(async () => {
    if (root) await act(async () => root!.unmount());
    w.close();
    for (const [k, d] of previous) {
      if (d) Object.defineProperty(globalThis, k, d);
      else delete (globalThis as any)[k];
    }
  });
  return {
    w,
    async mount() { root = createRoot(w.document.getElementById('root')!); await act(async () => root!.render(createElement(App))); },
    async reload() {
      await act(async () => root!.unmount());
      root = createRoot(w.document.getElementById('root')!);
      await act(async () => root!.render(createElement(App)));
    },
    text() { return w.document.body.textContent!; },
    async click(label: string) {
      const btn = [...w.document.querySelectorAll('button')].find(b => (b.getAttribute('aria-label') || b.textContent?.trim()) === label);
      assert.ok(btn, `button not found: ${label}`);
      await act(async () => btn.dispatchEvent(new w.MouseEvent('click', { bubbles: true })));
    },
  };
}

test('刷新或直接打开 #setup：未请求定位时不显示假转圈，提供定位入口', async t => {
  let calls = 0;
  const b = browser(t, '#setup', () => calls++);
  await b.mount();
  assert.equal(calls, 0);
  assert.ok(!b.text().includes('正在获取你的位置'));
  assert.ok(b.text().includes('获取我的位置'));
});

const position = { coords: { latitude: 40.8079, longitude: -73.9641, accuracy: 15 } } as GeolocationPosition;

test('从首页定位成功后刷新：显示可操作的定位入口，不假装仍在请求', async t => {
  let calls = 0;
  const b = browser(t, '', (ok: PositionCallback) => { calls++; ok(position); });
  await b.mount();
  await b.click('从我的位置出发');
  assert.ok(b.text().includes('当前位置'));
  assert.ok(b.text().includes('地图尚未接通'));
  await b.reload();
  assert.equal(calls, 1);
  assert.ok(b.text().includes('获取我的位置'));
  assert.ok(!b.text().includes('正在获取你的位置'));
});

test('真实页面定位无回调：15秒后显示重试；重试可成功，旧回调不覆盖新结果', async t => {
  const successes: PositionCallback[] = [];
  const b = browser(t, '#setup', (ok: PositionCallback) => successes.push(ok));
  await b.mount();
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 0 });
  await b.click('获取我的位置');
  assert.ok(b.text().includes('正在获取你的位置'));
  await act(async () => t.mock.timers.tick(15000));
  assert.ok(b.text().includes('没拿到你的位置'));
  assert.ok(!b.text().includes('正在获取你的位置'));
  assert.ok(b.w.document.querySelector<HTMLButtonElement>('.cta button')!.disabled);
  await b.click('重试定位');
  await act(async () => successes[1](position));
  await act(async () => successes[0]({ coords: { latitude: 0, longitude: 0, accuracy: 999 } } as GeolocationPosition));
  assert.ok(b.text().includes('当前位置'));
  assert.ok(!b.text().includes('不在曼哈顿'));
});

test('拒绝定位：立即结束等待，并显示重试和明确的演示入口', async t => {
  const b = browser(t, '', (_ok: any, fail: PositionErrorCallback) => fail({ code: 1 } as GeolocationPositionError));
  await b.mount();
  await b.click('从我的位置出发');
  assert.ok(b.text().includes('定位权限被拒绝'));
  assert.ok(b.text().includes('重试定位'));
  assert.ok(b.text().includes('从哥大体验'));
  assert.ok(!b.text().includes('正在获取你的位置'));
});

test('取消后重试：取消立即恢复入口，迟到的旧定位不能覆盖新请求', async t => {
  const successes: PositionCallback[] = [];
  const b = browser(t, '#setup', (ok: PositionCallback) => successes.push(ok));
  await b.mount();
  await b.click('获取我的位置');
  await b.click('取消定位');
  assert.ok(b.text().includes('获取我的位置'));
  await b.click('获取我的位置');
  await act(async () => successes[0](position));
  assert.ok(b.text().includes('正在获取你的位置'));
  await act(async () => successes[1](position));
  assert.ok(b.text().includes('当前位置'));
});

test('请求中离开设置页再返回：取消旧请求并恢复可点击入口', async t => {
  let lateSuccess: PositionCallback;
  const b = browser(t, '#setup', (ok: PositionCallback) => { lateSuccess = ok; });
  await b.mount();
  await b.click('获取我的位置');
  await b.click('返回首页');
  await act(async () => {
    b.w.location.hash = '#setup';
    b.w.dispatchEvent(new b.w.HashChangeEvent('hashchange'));
  });
  await act(async () => lateSuccess!(position));
  assert.ok(b.text().includes('获取我的位置'));
  assert.ok(!b.text().includes('正在获取你的位置'));
});

test('系统调用抛错：结束等待并允许重试，不吞掉异常', async t => {
  browser(t, '#setup', () => { throw new Error('system location unavailable'); });
  const g = await getPosition();
  assert.equal(g.status, 'error');
  if (g.status === 'error') assert.equal(g.code, 'unavailable');
});

test('页面后台期间已过期限：恢复可见时立即结束等待', async t => {
  const b = browser(t);
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 0 });
  let result: any;
  getPosition().then(r => { result = r; });
  // 只推进墙钟，不执行被系统暂停的定时器。
  t.mock.timers.setTime(20000);
  b.w.document.dispatchEvent(new b.w.Event('visibilitychange'));
  await Promise.resolve();
  assert.equal(result?.code, 'timeout');
});

test('不支持定位：立即报告原因，无假转圈', async t => {
  const b = browser(t);
  delete (b.w.navigator as any).geolocation;
  const g = await getPosition();
  assert.equal(g.status, 'error');
  if (g.status === 'error') assert.equal(g.code, 'unsupported');
});

test('非安全网页：立即报告 HTTPS 要求，不请求定位', async t => {
  let calls = 0;
  const b = browser(t, '#setup', () => calls++);
  Object.defineProperty(b.w, 'isSecureContext', { value: false });
  const g = await getPosition();
  assert.equal(g.status, 'error');
  if (g.status === 'error') assert.equal(g.code, 'insecure');
  assert.equal(calls, 0);
});

test('直接进入 #setup 后点击定位：同时启动地图；缺地点定位时明确说明而非转圈', async t => {
  const b = browser(t, '#setup', (ok: PositionCallback) => ok(position));
  let imports = 0;
  const google = { maps: { importLibrary: async () => { imports++; return {}; } } };
  (b.w as any).SURPRISE_WALK_CONFIG = { GOOGLE_MAPS_API_KEY: 'TEST_ONLY_NOT_A_REAL_KEY' };
  (b.w as any).google = google;
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'google');
  Object.defineProperty(globalThis, 'google', { value: google, configurable: true });
  t.after(() => { if (previous) Object.defineProperty(globalThis, 'google', previous); else delete (globalThis as any).google; });
  await b.mount();
  assert.equal(imports, 0);
  await b.click('获取我的位置');
  assert.equal(imports, 1);
  assert.ok(b.text().includes('当前位置'));
  assert.equal(b.w.document.querySelector<HTMLButtonElement>('.cta button')!.disabled, false);
  await b.click('抽一个目的地');
  assert.ok(b.text().includes('暂时没有可导航的地点'));
  assert.ok(!b.text().includes('正在抽取'));
});

test('浏览器始终不回调：应用在 15 秒结束等待，不依赖浏览器原生 timeout', async t => {
  browser(t);
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 0 });
  let result: any;
  getPosition().then(r => { result = r; });
  t.mock.timers.tick(15000);
  await Promise.resolve();
  assert.equal(result?.status, 'error');
  assert.equal(result?.code, 'timeout');
});

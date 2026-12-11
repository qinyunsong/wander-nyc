import json, subprocess, sys, time, os
from playwright.sync_api import sync_playwright, expect

DIST = sys.argv[1]
SHOTS = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'shots'); os.makedirs(SHOTS, exist_ok=True)
FAKE = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'fake_google.js')).read()
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8765', '-d', DIST], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
URL = 'http://localhost:8765/'
COL = {'latitude': 40.8079, 'longitude': -73.9641, 'accuracy': 15}
places = json.load(open(os.path.join(DIST, 'data/places.json')))['places']
overrides = {p['id']: {'placeId': 'TEST_' + p['id'], 'placeIdStatus': 'verified', 'entrance': None} for p in places}
results = []
def check(name, cond):
    results.append((name, bool(cond))); print(('PASS ' if cond else 'FAIL ') + name)

def new(browser, mobile=True, geo=None, perm=True, key=False, fake='ok', reduced=False, init=''):
    ctx = browser.new_context(viewport={'width': 390, 'height': 844} if mobile else {'width': 1280, 'height': 800},
                              device_scale_factor=2 if mobile else 1, is_mobile=mobile, has_touch=mobile,
                              geolocation=geo, permissions=['geolocation'] if perm and geo else [],
                              reduced_motion='reduce' if reduced else 'no-preference', locale='zh-CN')
    js = ''
    if key: js += "localStorage.setItem('sw.devApiKey','TEST_KEY');localStorage.setItem('sw.navOverrides.v1', %s);" % json.dumps(json.dumps(overrides))
    js += init
    if js: ctx.add_init_script(js)
    if fake == 'ok': ctx.route('**/maps.googleapis.com/**', lambda r: r.fulfill(status=200, content_type='text/javascript', body=FAKE))
    elif fake == 'fail': ctx.route('**/maps.googleapis.com/**', lambda r: r.abort())
    page = ctx.new_page()
    errs = []
    page.on('pageerror', lambda e: errs.append(str(e)))
    return ctx, page, errs

with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])

    # 1 首页
    ctx, page, errs = new(b)
    page.goto(URL); page.wait_for_selector('text=从我的位置出发')
    page.screenshot(path=f'{SHOTS}/01_home_mobile.png', full_page=True)
    check('首页四档时长', page.locator('.seg button').count() == 4)
    check('首页标题Wander NYC且无旧文案', page.locator('.brand h1').inner_text()=='Wander NYC' and page.title()=='Wander NYC' and '不用想去哪' not in page.content() and '授权定位，选时长' not in page.content() and '查看完整地点目录' not in page.content() and '不会使用也不会冒充' not in page.content())
    check('首页演示标记', page.locator('.home-controls .badge').inner_text()=='演示')
    page.click('.seg button:has-text("45")')
    check('选择45分钟', page.locator('.seg button.on').inner_text().startswith('45'))
    for m in ['15','30','60']:
        page.click(f'.seg button:has-text("{m}")'); check(f'选择{m}分钟', page.locator('.seg button.on').inner_text()==m)
    page.click('.navbar >> text=说明'); page.wait_for_selector('text=Wander NYC · 版本'); page.click('summary:has-text("哥大演示")'); check('说明页折叠展开', page.locator('text=起点固定在哥大').is_visible())
    page.click('.navbar >> text=我的发现'); page.wait_for_selector('.tabs'); page.click('.navbar >> text=出发'); page.wait_for_selector('.home-controls')
    # 目录完整
    page.click('.navbar >> text=地点目录'); page.wait_for_selector('.catalog-row')
    check('目录显示216条', page.locator('.count').inner_text()=='216' and page.locator('.alert').count()==0)
    page.fill('input[type=search]', 'Pier'); time.sleep(0.2)
    n = page.locator('.catalog-row').count(); check(f'目录搜索 Pier 有结果({n})', n >= 8)
    page.fill('input[type=search]', ''); time.sleep(0.2); page.locator('.row-head').first.click()
    page.screenshot(path=f'{SHOTS}/02_catalog.png', full_page=False)
    check('无JS错误(首页/目录)', not errs); ctx.close()

    # 2 真实定位：拒绝
    ctx, page, errs = new(b, geo=None, perm=False)
    page.goto(URL); page.click('text=从我的位置出发')
    page.wait_for_selector('text=没拿到你的位置。', timeout=20000)
    page.screenshot(path=f'{SHOTS}/03_geo_denied.png', full_page=True)
    check('定位拒绝有重试', page.locator('text=重试定位').count() == 1)
    check('定位拒绝有演示入口', page.locator('.alert >> text=从哥大体验').count() >= 1)
    check('抽取按钮禁用', page.locator('.cta button').is_disabled())
    ctx.close()

    # 3 真实定位成功但无 key
    ctx, page, errs = new(b, geo=COL)
    page.goto(URL); page.click('text=从我的位置出发')
    page.wait_for_selector('text=当前位置')
    check('无key时标注未连接', page.locator('text=地图尚未接通').count() == 1)
    check('无key时不能真实抽取', page.locator('.cta button').is_disabled())
    page.screenshot(path=f'{SHOTS}/04_nokey_real.png', full_page=True)
    ctx.close()

    # 4 服务范围外
    ctx, page, errs = new(b, geo={'latitude': 40.6782, 'longitude': -73.9442, 'accuracy': 20})
    page.goto(URL); page.click('text=从我的位置出发')
    page.wait_for_selector('text=你不在曼哈顿服务范围内。')
    check('范围外提示与哥大入口', page.locator('.alert >> text=从哥大体验').count() >= 1)
    ctx.close()

    # 5 演示（无 Google）完整流程
    ctx, page, errs = new(b)
    page.goto(URL); page.click('.seg button:has-text("45")'); page.click('text=从哥大体验')
    page.wait_for_selector('text=哥大出发')
    check('首页时长带入设置页(45)', '45 分钟' in page.inner_text('.summary-line'))
    check('演示设置页无大段说明', page.locator('text=未连接 Google 地图').count()==0 and page.locator('text=为什么不是').count()==0)
    for m in ['15', '30', '60']:
        page.click('.summary-line >> text=修改'); page.click(f'.seg button:has-text("{m}")')
        check(f'设置页改为{m}分钟', f'{m} 分钟' in page.inner_text('.summary-line'))
    page.click('.interest-grid >> text=公园花园'); check('兴趣选中', page.locator('.interest-grid button.on').inner_text().strip()=='公园花园')
    page.click('summary:has-text("更多偏好")'); check('更多偏好展开', page.locator('text=免费优先').is_visible())
    page.screenshot(path=f'{SHOTS}/05_demo_setup.png', full_page=True)
    page.click('text=抽一个目的地'); page.wait_for_selector('.explore')
    check('演示：示意图标记', page.locator('text=示意演示 · 非真实导航').count() == 1)
    check('演示：名称隐藏', page.locator('.mystery .eyebrow').inner_text() == '神秘地点' and page.locator('.reveal-title').count()==0)
    page.screenshot(path=f'{SHOTS}/06_demo_explore.png', full_page=True)
    page.click('.sub-actions >> text=换一个'); time.sleep(0.3); page.wait_for_selector('.explore')
    for _ in range(4): page.click('text=模拟前进一段')
    page.wait_for_selector('text=揭晓目的地')
    page.click('text=揭晓目的地'); page.wait_for_selector('.reveal.open', timeout=3000)
    time.sleep(0.8)
    name = page.locator('.reveal-title h1').inner_text()
    check(f'揭晓名称({name})', len(name) > 0)
    page.click('.reveal-actions .fav'); page.click('.rate >> text=喜欢')
    page.screenshot(path=f'{SHOTS}/07_reveal.png', full_page=True)
    page.click('text=查看我的发现'); page.wait_for_selector('.li')
    check('我的发现有记录', page.locator('.li').count() >= 1 and '演示' in page.content())
    page.click('.tabs >> text=收藏'); check('收藏出现', page.locator('.li').count() == 1)
    page.screenshot(path=f'{SHOTS}/08_mine.png', full_page=True)
    page.reload(); page.wait_for_selector('.tabs')
    check('刷新后记录仍在(localStorage)', page.locator('.tabs button').first.inner_text().endswith('1'))
    check('无JS错误(演示)', not errs); ctx.close()

    # 6 有 key（测试替身）真实流程
    ctx, page, errs = new(b, geo=COL, key=True)
    page.goto(URL); page.click('text=从我的位置出发')
    page.wait_for_selector('text=当前位置'); page.wait_for_function("!document.body.innerText.includes('正在连接地图')")
    check('真实模式可抽取', page.locator('.cta button').is_enabled())
    page.click('text=抽一个目的地'); page.wait_for_selector('.walk-stats', timeout=10000)
    calls = page.evaluate('[window.__matrixCalls, window.__matrixElements, window.__routeCalls]')
    check(f'请求数受控 矩阵{calls[0]}次/{calls[1]}元素/路线{calls[2]}次', calls[0] <= 4 and calls[1] <= 40 and calls[2] == 1)
    check('显示Google全程时间', '24 分钟' in page.inner_text('.walk-stats'))
    check('显示Google警告', page.locator('text=测试警告').count() == 1)
    page.click('.steps-toggle'); check('分步指引2步', page.locator('.step-list li').count() == 2)
    page.screenshot(path=f'{SHOTS}/09_real_explore.png', full_page=True)
    page.click('.sub-actions >> text=重新规划'); time.sleep(0.3)
    check('重新规划触发路线请求', page.evaluate('window.__routeCalls') == 2)
    # 路线失败
    page.evaluate('window.__FAKE_ROUTE_FAIL = true'); page.click('.sub-actions >> text=重新规划')
    page.wait_for_selector('text=路线请求失败'); check('路线失败有重试', page.locator('.banner.error >> text=重试').count() == 1)
    page.evaluate('window.__FAKE_ROUTE_FAIL = false'); page.click('.banner.error >> text=重试'); page.wait_for_selector('.walk-stats')
    # 换地点
    first = page.evaluate('window.__routeCalls'); page.click('.sub-actions >> text=换一个'); page.wait_for_function(f'window.__routeCalls > {first}')
    check('换地点重新抽取并规划', True)
    # 定位漂移：精度差 → 手动确认
    ctx.set_geolocation({'latitude': 40.8079, 'longitude': -73.9641, 'accuracy': 150}); time.sleep(1.5)
    check('精度差时显示手动确认', page.locator('text=我已到达').count() == 1 and page.locator('text=到了可手动确认').count() == 1)
    page.click('text=我已到达'); page.wait_for_selector('text=确认已经到达？')
    page.screenshot(path=f'{SHOTS}/10_manual_confirm.png'); page.click('text=还没到')
    # 走到终点 → 自动到达
    ctx.set_geolocation({'latitude': 40.8035, 'longitude': -73.9585, 'accuracy': 12}); time.sleep(1.5)
    page.wait_for_selector('text=揭晓目的地', timeout=5000)
    check('到达终点自动解锁', page.locator('.mystery .eyebrow').inner_text() == '你到了')
    page.click('text=揭晓目的地'); page.wait_for_selector('.reveal-title h1')
    check('真实揭晓显示Google步行时间', '单程约 24 分钟' in page.content())
    check('无JS错误(真实)', not errs)
    ctx.close()

    # 7 无候选
    ctx, page, errs = new(b, geo=COL, key=True, init='window.__FAKE_MINUTES = 200;')
    page.goto(URL); page.click('text=从我的位置出发'); page.wait_for_selector('text=当前位置')
    page.wait_for_function("!document.body.innerText.includes('正在连接地图')")
    page.click('text=抽一个目的地'); page.wait_for_selector('.setup .alert', timeout=10000)
    check('无候选时明确告知', '没有找到步行' in page.inner_text('.setup .alert'))
    page.screenshot(path=f'{SHOTS}/11_no_candidates.png', full_page=True)
    ctx.close()

    # 8 地图加载失败
    ctx, page, errs = new(b, geo=COL, key=True, fake='fail')
    page.goto(URL); page.click('text=从我的位置出发')
    page.wait_for_selector('text=地图连接失败。', timeout=20000)
    check('地图失败提示+重试', page.locator('.alert >> text=重试').count() == 1)
    page.screenshot(path=f'{SHOTS}/12_map_fail.png', full_page=True)
    ctx.close()

    # 9 电脑布局 + 减少动态效果
    ctx, page, errs = new(b, mobile=False, geo=COL, key=True, reduced=True)
    page.goto(URL); page.screenshot(path=f'{SHOTS}/13_home_desktop.png')
    page.click('text=从我的位置出发'); page.wait_for_selector('text=当前位置')
    page.wait_for_function("!document.body.innerText.includes('正在连接地图')")
    page.click('text=抽一个目的地'); page.wait_for_selector('.walk-stats')
    anim = page.evaluate("getComputedStyle(document.querySelector('.mystery-badge')).animationName")
    check(f'减少动态效果生效({anim})', anim == 'none')
    page.screenshot(path=f'{SHOTS}/14_explore_desktop.png')
    ctx.close()
    b.close()
srv.terminate()
failed = [n for n, ok in results if not ok]
print(f'\n{len(results)-len(failed)}/{len(results)} 通过'); print('失败：', failed)

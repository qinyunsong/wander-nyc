# Wander NYC · 漫步纽约

[在线体验](https://wandernyc.netlify.app) · [项目截图](docs/screenshots/)

An interactive surprise walk through Manhattan. Choose a walking time and interests, then discover a destination from 216 curated places. The site includes a clearly labeled demo mode when Google Maps is not configured.

![Wander NYC mobile home screen](docs/screenshots/01_home_mobile.png)

选择单程步行时长和兴趣，从 216 个曼哈顿地点里抽一个神秘目的地；网站内显示 Google 地图、步行路线和分步指引，到达后揭晓。

技术：React 19 + TypeScript，用 esbuild 打包成纯静态网站（没有服务器、没有数据库），可以放到任何静态托管上。

## 0.3.3 地点定位补齐

- 为 MH001–MH216 全部补入有来源的地图参考点：109 个官方门牌点、63 个街口/入口附近点、44 个地标或邻近步道点。
- 来源为 NYC Planning GeoSearch / PAD、Central Park Conservancy 和 OpenStreetMap。逐条来源、核对日期和到达说明都在定位文件中；这些点不是实地 GPS，也不是 Google Place ID。
- 保留原始 216 条记录及全部非定位筛选规则。暂停、条件待确认、资料待核的地点不会因有坐标就被派发。
- 保留 0.3.2 的 15 秒定位期限、取消和重试修复。
- 新部署包的 `config.js` 是空模板。上传前，用你已正确填好 key 的文件覆盖；或者只在 `GOOGLE_MAPS_API_KEY` 的双引号内填入 key，`GOOGLE_MAP_ID` 可保持空字符串。
- 尚未调用真实 Google 服务。自动测试使用模拟路线结果，不能代替正式域名和手机上的真实导航验收。
- 核对表：`public/data/location-audit.csv`；来源证据：`data-source/location-evidence-2026-11-18.json`；详细边界：`docs/LOCATION_DATA.md`。

## 0.3.2 定位修复

- 修复刷新或直接打开 `#setup` 时没有请求位置却一直显示定位中的问题。现在显示“获取我的位置”，点击后同时启动定位和地图连接。
- 单次定位增加独立的 15 秒应用期限、取消入口与后台恢复检查。超时/拒绝/系统错误都会结束等待；迟到的旧回调不会覆盖新定位。
- 保留高精度定位选项、原来的分类、抽取规则和全部 216 条地点，不填充未经核实的坐标。
- 0.3.2 当时未补充地点位置；0.3.3 已在独立定位文件中补齐地图来源参考点。
- 更新部署：解压新的部署包，用你已经填好 key 的旧 `config.js` 覆盖新文件夹内的同名文件，然后把整个新文件夹上传到现有 Netlify 项目的 Deploys。原始 ZIP 和新源码不包含你的 key。
- 新增 `tests/location.test.ts` 回归测试，覆盖直接打开、刷新、无回调超时、权限拒绝、取消与重试、旧回调、页面离开、后台恢复及地图重新初始化。定位与 Google 服务使用测试替身；仍需在真实设备和你的正式域名上验收。

---

## 一、本地运行（第一次）

1. 安装 [Node.js](https://nodejs.org/)（选 LTS 版本）。
2. 打开终端，进入项目文件夹：
   ```bash
   cd wander-nyc
   npm install          # 下载依赖，只需一次
   npm run dev          # 启动本地预览
   ```
3. 浏览器打开 <http://localhost:5173>。
   - `localhost` 被浏览器视为安全来源，所以本地也能测试定位。
   - 用手机测试真实定位，需要先部署到 https 网址（见第三部分）。

其他命令：

| 命令 | 作用 |
|---|---|
| `npm test` | 运行抽取逻辑、数据完整性与定位流程的回归测试 |
| `npm run typecheck` | TypeScript 类型检查 |
| `npm run build` | 生成可部署的 `dist/` 文件夹 |
| `npm run import-data -- 路径/Manhattan_216_Places.xlsx` | 从 Excel 重新生成地点数据（需要 Python 和 `pip install openpyxl`） |

## 二、连接 Google 地图（创建 API key）

没有 key 时，网站仍可运行，但只有“哥大示意演示”，会明确标注“未连接真实地图与路线”。

1. **创建项目**：打开 <https://console.cloud.google.com/>，顶部“选择项目 › 新建项目”，命名如 `wander-nyc`。
2. **设置结算**：左侧菜单“结算”，关联一个结算账号（需要信用卡；Google Maps Platform 每个 API 有每月免费用量，超过才收费）。
3. **启用 API**（“API 和服务 › 库”里逐个搜索并启用）：
   - **Maps JavaScript API**：地图
   - **Routes API**：步行路线与候选步行时间（网页里的 `Route` / `RouteMatrix` 类使用它）
   - **Places API (New)**：用 Place ID 作为路线终点，以及“地点核对”页的查找
   - 不要启用旧版 Directions API / Distance Matrix API / Places API（它们已进入 Legacy，新项目不需要）。
4. **创建 key**：“API 和服务 › 凭据 › 创建凭据 › API 密钥”。
5. **限制 key（很重要）**，点开刚建的 key：
   - 应用限制：选“网站”，添加你的网址，例如 `https://你的网站.netlify.app/*`，本地测试再加 `http://localhost:5173/*`。
   - API 限制：选“限制密钥”，只勾上面三个 API。
6. **设置配额上限**（防止意外账单）：“API 和服务 › 已启用的 API”，分别点进 Routes API、Places API (New)，在“配额与系统限制”里把每日请求数调低（例如每天 1,000）。也可以在“结算 › 预算和提醒”里设一个预算提醒。
7. **填入 key**：把 `public/config.example.js` 复制为 `public/config.js`，填入 `GOOGLE_MAPS_API_KEY`。
   - 浏览器用的地图 key 必然会出现在网页源码里，这是正常的；安全靠第 5、6 步的限制。
   - 不要把账号密码、服务账号 JSON 或任何服务器密钥放进项目。`config.js` 已在 `.gitignore` 中，不会被提交到 Git。
   - 只想在自己浏览器里临时试用：网站“说明 › 开发者设置”可以粘贴 key（只保存在本浏览器）。

## 三、地点定位与后续复核

本版已将 216 条有来源的参考坐标发布在 `public/data/place-overrides.json`，加载时与原始地点库合并。无需再为每个地点手工搜 Place ID，就可以把符合其他规则的地点交给 Google 计算步行路线。

门牌点可能在建筑范围内，公园及街区使用指定入口附近或步道参考点。真实到达入口、楼层和临时围挡尚未实地确认。具体到达说明可在揭晓页展开查看。

以后如需提高入口精度：
1. 打开“说明 › 开发者设置 › 地点核对工具”，或网址末尾加 `#tools`。
2. 点“查找 Place ID”并对照名称、地址人工确认；或人在现场时记录入口 GPS（精度需 ≤30 米）。
3. 定位优先级为：实地入口 GPS → 人工确认的 Google Place ID → 地图来源参考点。
4. “复制 JSON”会保留全部发布定位与本浏览器的修改。覆盖 `public/data/place-overrides.json` 后重新构建部署。撤销会显式清除该地点定位。

只有同时满足原有开放、资料核验、时长及偏好规则的地点才会进入派发池。补齐定位不代表 216 条都会被派发。

## 四、部署（任选一种）

**更新现有 Netlify 项目**：运行 `npm run build`，将已填 key 的 `config.js` 放入 `dist/`。进入现有 `wandernyc` 项目的 Deploys，上传整个 `dist` 文件夹；部署包用户直接上传解压后的 `wander-nyc-site` 文件夹。网址保持 `https://wandernyc.netlify.app`。

**GitHub Pages / Vercel / Firebase Hosting**：构建命令 `npm run build`，发布目录 `dist`。

注意：`config.js` 没有提交到 Git。用 Git 自动部署时，需要在构建后放入 `dist/config.js`；或者暂时把 `config.js` 从 `.gitignore` 移除（因为 key 已经设了网站限制）。

## 五、功能边界

| 来源 | 内容 |
|---|---|
| Google 提供 | 地图、步行路线几何、距离、预计时间、分步文字、路线警告、Place ID |
| 本网站实现 | 地点库筛选与抽取、隐藏终点、位置点与精度圈、剩余距离估算、偏离提示、到达判断、揭晓、收藏与记录 |
| 未实现（需原生 App / Navigation SDK 等另行授权） | 语音播报、自动改道、锁屏/后台定位、离线地图 |

偏离路线时只提示，由用户手动点“重新规划”，不会自动改路线。

## 六、抽取逻辑

1. 条件筛选：开放状态、资料核验、已核实定位、预约与开放时间设置、兴趣。
2. 距离粗筛：用直线距离排除明显过近或过远的地点。优先使用实地入口，其次用地图参考点并保留 100 米粗筛余量；都没有时才用片区中心。真实时间仍由 Google 验证。
3. 按权重随机取最多 10 个候选，一次 Google RouteMatrix 请求拿到真实步行时间。只保留落在档位内的地点：15→10–20、30→23–37、45→38–52、60→53–67 分钟。
4. 不够就再取一批。每次抽取最多 4 次矩阵请求（约 40 个元素），加 1 次完整路线请求。
5. 在合格地点中随机抽一个。最近 5 次去过的地点权重降为 5%，30 天内去过的降为 25%。“换一个地点”会排除本次已出现过的地点。
6. 一个都没有时明确告知，并建议调整时长或兴趣。

## 七、数据文件

- `public/data/places.json`：216 条记录。原表 14 列全部保留；补充字段（兴趣、费用等级、开放状态、是否预约、提示语等）都注明了推导规则。提示语是按类别生成的模板，可以人工改写。
- `public/data/place-overrides.json`：216 条地图参考点及其来源、核对方法。以后可加入已确认 Place ID 或实地 GPS；不保存 Google 搜索返回的名称、地址或坐标。
- 图片：未收集。如需加入，要注明来源和使用许可。

## 八、Google 条款提醒

- 网站已有“说明”页，引用了 Google 地图附加服务条款和 Google 隐私权政策（Routes API 要求公开的使用条款与隐私说明）。正式上线前建议再请专业人士看一下。
- 地图左下角、右下角的 Google 标识和署名不能遮挡，当前布局已避开。

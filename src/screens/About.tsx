import { useState } from 'react';
import type { GoogleState } from '../App';
import { getApiKey } from '../lib/config';
import { storage } from '../lib/storage';

export function About({ gState, onKeyChanged }: { gState: GoogleState; onKeyChanged: () => void }) {
  const k = getApiKey();
  const [devKey, setDevKey] = useState(storage.getDevKey());
  return (
    <main className="screen about">
      <header className="screen-head"><h1>说明</h1></header>
      <p className="lead-sm"><b>Wander NYC</b> 帮你抽一个曼哈顿的神秘目的地，走到了再揭晓。</p>

      <details className="fold">
        <summary>地图与导航</summary>
        <ul className="plain">
          <li>地图、步行路线、距离、时间和分步指引由 Google 提供。</li>
          <li>地点筛选、随机抽取、隐藏终点、到达判断和揭晓由本网站完成。</li>
          <li>不提供语音播报、自动改道、锁屏后台定位和离线地图。偏离路线时请手动“重新规划”。</li>
          <li>定位精度受手机和环境影响，高楼间可能偏差几十米，所以保留了手动“我已到达”。</li>
        </ul>
      </details>

      <details className="fold">
        <summary>哥大演示</summary>
        <ul className="plain">
          <li>起点固定在哥大 Broadway & W 116th St 校门附近，不使用、也不冒充你的真实位置。</li>
          <li>地图未接通时为“示意演示”：画面是示意图，不是真实街道；时长仅为粗略估计；用“模拟前进”体验到达与揭晓。</li>
          <li>地图接通且有已核实定位的地点时，演示会使用真实步行路线，只是起点为演示位置。</li>
        </ul>
      </details>

      <details className="fold">
        <summary>地点与抽取</summary>
        <ul className="plain">
          <li>目录保留全部地点。只有开放、资料已核实、定位已确认的地点会被抽中；需预约或有开放时间的场馆可在设置中选择是否包含。</li>
          <li>抽中前会用 Google 步行路线确认单程时间在所选档位内；没有合适地点时会直接告诉你。</li>
          <li>最近去过的地点不太容易再次出现。</li>
          <li>216 个地点已补入有来源的地址、街口或步道参考坐标，核对日期为 2026-11-18。参考坐标不代表实地 GPS 或已验证的精确入口；抵达后请按现场标识前往入口。</li>
          <li>定位来源：<a href="https://geosearch.planninglabs.nyc/" target="_blank" rel="noopener noreferrer">NYC Planning GeoSearch</a>、<a href="https://www.centralparknyc.org/locations" target="_blank" rel="noopener noreferrer">Central Park Conservancy</a> 与 <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap contributors（ODbL）</a>。每条来源可在地点核对工具中查看；<a href="data/location-audit.csv" download>下载定位核对表</a>。</li>
        </ul>
      </details>

      <details className="fold">
        <summary>定位与隐私</summary>
        <ul className="plain">
          <li>只有点击“从我的位置出发”、获取或重试定位后才会请求位置。位置用于计算路线，会发送给 Google 路线服务；本网站没有服务器。</li>
          <li>探索记录、收藏和设置只保存在本浏览器，可在“我的发现”中清除。</li>
        </ul>
      </details>

      <details className="fold">
        <summary>条款</summary>
        <p className="fine">本网站使用 Google Maps Platform。使用即表示你同意 <a href="https://maps.google.com/help/terms_maps/" target="_blank" rel="noopener noreferrer">Google 地图/Google 地球附加服务条款</a> 与 <a href="https://policies.google.com/privacy" target="_blank" rel="noopener noreferrer">Google 隐私权政策</a>。开放时间、票价以官方当日信息为准；步行时请注意交通安全。</p>
      </details>

      <details className="fold">
        <summary>开发者设置</summary>
        <p className="fine">地图状态：{gState.status === 'ready' ? '已连接' : gState.status === 'nokey' ? '未配置 API key' : gState.status === 'error' ? `连接失败（${gState.message}）` : '未连接'}；key 来源：{k.source === 'config' ? 'config.js' : k.source === 'browser' ? '本浏览器临时填写' : '无'}。</p>
        <p className="fine">正式使用请写在网站根目录的 <code>config.js</code>。下框仅供在本浏览器临时测试，只填 API key，不要填账号密码。</p>
        <input type="text" value={devKey} onChange={(e) => setDevKey(e.target.value)} placeholder="AIza…（仅测试用）" aria-label="临时 API key" autoComplete="off" spellCheck={false} />
        <div className="row">
          <button className="btn small navy" onClick={() => { storage.setDevKey(devKey.trim()); onKeyChanged(); }}>保存并重新加载</button>
          <button className="btn small quiet" onClick={() => { storage.setDevKey(''); setDevKey(''); onKeyChanged(); }}>清除</button>
        </div>
        <p className="fine"><a href="#tools">地点核对工具</a></p>
      </details>

      <p className="fine center version">Wander NYC · 版本 {typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : 'dev'}</p>
    </main>
  );
}

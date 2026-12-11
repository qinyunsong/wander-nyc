// 复制本文件为 config.js，填入你在 Google Cloud 创建的“浏览器用” API key。
// 注意：浏览器端的 Maps key 一定会出现在网页源码里，这是正常的；
// 安全靠的是在 Google Cloud 里给 key 设置“网站限制（HTTP referrer）”和“API 限制”，以及配额上限。
// 不要把账号密码、服务账号 JSON 或任何服务器密钥写在这里。
window.SURPRISE_WALK_CONFIG = {
  GOOGLE_MAPS_API_KEY: "",
  // 可选：在 Google Cloud 创建的 Map ID（可用云端样式隐藏地点标签）。留空则用内置样式隐藏地点标签。
  GOOGLE_MAP_ID: "",
};

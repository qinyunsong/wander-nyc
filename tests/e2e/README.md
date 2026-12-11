浏览器端到端测试（可选）：需要 Python 的 playwright 和 Chrome。
`fake_google.js` 是测试专用的 Google 替身，只在测试中拦截 maps.googleapis.com，不会随网站发布。
运行：npm run build && python3 tests/e2e/run_e2e.py dist

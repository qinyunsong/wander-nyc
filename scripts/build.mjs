// 生产构建：把 src/ 打包到 dist/，并复制 public/ 里的静态文件。
import { build } from 'esbuild';
import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';

// 版本号：package.json 的 version + 构建时间（纽约时间日期），显示在“说明”页底部
import pkg from '../package.json' with { type: 'json' };
const APP_VERSION = `${pkg.version}-${new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '')}`;

rmSync('dist', { recursive: true, force: true });
mkdirSync('dist', { recursive: true });
cpSync('public', 'dist', { recursive: true });
// 缺少本地配置时提供空模板；部署更新时用原网站的 config.js 覆盖，保留 key。
if (!existsSync('dist/config.js')) cpSync('public/config.example.js', 'dist/config.js');
await build({
  entryPoints: { app: 'src/main.tsx' },
  bundle: true,
  minify: true,
  sourcemap: true,
  format: 'esm',
  target: ['es2020', 'safari15'],
  jsx: 'automatic',
  outdir: 'dist',
  define: { 'process.env.NODE_ENV': '"production"', __APP_VERSION__: JSON.stringify(APP_VERSION) },
  logLevel: 'info',
});
console.log(`版本 ${APP_VERSION}`);
console.log('✓ 构建完成：dist/ 可以直接部署到任何静态网站托管（Netlify、Vercel、GitHub Pages、Firebase Hosting…）');

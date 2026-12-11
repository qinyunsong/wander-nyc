// 本地开发：边改边看。打开 http://localhost:5173
import { context } from 'esbuild';
import { cpSync, mkdirSync } from 'node:fs';

mkdirSync('dist', { recursive: true });
cpSync('public', 'dist', { recursive: true });
const ctx = await context({
  entryPoints: { app: 'src/main.tsx' },
  bundle: true,
  sourcemap: true,
  format: 'esm',
  jsx: 'automatic',
  outdir: 'dist',
  define: { 'process.env.NODE_ENV': '"development"', __APP_VERSION__: '"dev"' },
  logLevel: 'info',
});
await ctx.watch();
// 支持预览工具传入端口/主机；直接 npm run dev 时仍使用 localhost:5173。
const args = process.argv.slice(2);
const option = (name, fallback) => args.includes(name) ? args[args.indexOf(name) + 1] : fallback;
const requestedPort = Number(option('--port', '5173'));
const { port } = await ctx.serve({ servedir: 'dist', port: requestedPort, host: option('--host', '127.0.0.1') });
if (args.includes('--strictPort') && port !== requestedPort) { await ctx.dispose(); throw new Error(`Port ${requestedPort} unavailable`); }
console.log(`\n  本地预览： http://localhost:${port}\n  （改了 public/ 里的文件需要重启此命令）\n`);

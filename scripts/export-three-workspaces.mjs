import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { build } from 'vite';
import react from '@vitejs/plugin-react';

const root = resolve(import.meta.dirname, '..');
const logo = (await readFile(resolve(root, 'public/brand-logo.png'))).toString('base64');
const routeImport = JSON.stringify(resolve(root, 'scripts/three-workspaces/route.js').replaceAll('\\', '/'));
const routeFiles = ['/src/Workspace.jsx', '/src/CompactIndex.jsx', '/app/research/research-panel.tsx'];

const result = await build({
  root,
  configFile: false,
  publicDir: false,
  define: { 'process.env.NODE_ENV': JSON.stringify('production') },
  plugins: [{
    name: 'offline-preview-routing',
    enforce: 'pre',
    transform(source, id) {
      const path = id.replaceAll('\\', '/');
      if (path.endsWith('/src/draft-cache.js')) {
        return 'import { previewStorage } from ' + routeImport + ';\n' +
          source.replace('globalThis.localStorage', 'previewStorage');
      }
      if (path.endsWith('/app/research/studio/report.tsx')) {
        return source.replace('業務記錄 · 報告生成時的快照', '離線示例資料 · 僅供介面預覽');
      }
      if (!routeFiles.some(file => path.endsWith(file))) return;
      // An offline file can update its fragment, but not its path or query.
      const adapted = source.replace(/\b(?:window\.)?location\.(search|href|assign)\b/g, 'previewRoute.$1')
        .replace(/\bhistory\.(pushState|replaceState)\b/g, 'previewRoute.$1')
        .replaceAll('navigator.onLine', 'true')
        .replaceAll('/brand-logo.png', 'data:image/png;base64,' + logo)
        .replace("'/\?screen=login&switchAccount=1'", "'#office'");
      return 'import { previewRoute } from ' + routeImport + ';\n' + adapted;
    },
  }, react()],
  build: {
    write: false,
    cssCodeSplit: false,
    chunkSizeWarningLimit: 2500,
    lib: {
      entry: resolve(root, 'scripts/three-workspaces/entry.jsx'),
      name: 'ChittatPreview',
      formats: ['iife'],
    },
  },
});
const output = (Array.isArray(result) ? result[0] : result).output;
const js = output.find(item => item.type === 'chunk' && item.isEntry)?.code;
const css = output.filter(item => item.type === 'asset' && item.fileName.endsWith('.css')).map(item => item.source).join('\n');
if (!js || !css) throw new Error('The preview JavaScript or styles are missing.');
const html = `<!doctype html>
<html lang="zh-HK">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; frame-src blob:; connect-src 'none'; form-action 'none'; base-uri 'none'">
<title>高陞機電維修 · 三端介面預覽</title>
<style>${css.replace(/<\/style/gi, '<\\/style')}</style>
</head>
<body><div id="root"></div><noscript>請啟用 JavaScript 以切換三端預覽。</noscript>
<script>${js.replace(/<\/script/gi, '<\\/script')}</script>
</body>
</html>`;

const target = resolve(process.argv[2] || resolve(root, 'output/chittat-three-workspaces-2026-11-25.html'));
await mkdir(resolve(target, '..'), { recursive: true });
await writeFile(target, html);
console.log(`Saved ${target} (${Buffer.byteLength(html)} bytes)`);

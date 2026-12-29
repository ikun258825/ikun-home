// Package the local UI and parsing logic into a browser file for offline demonstrations.
import { build } from 'vite'
import react from '@vitejs/plugin-react'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
const output = await build({
  configFile: false,
  plugins: [react()],
  publicDir: false,
  build: {
    target: 'chrome86',
    cssCodeSplit: false,
    write: false,
    assetsInlineLimit: 1e6,
    rollupOptions: { input: 'src/main.tsx', output: { format: 'iife', inlineDynamicImports: true } },
  },
})
const logo = 'data:image/svg+xml;base64,' + readFileSync('public/icon.svg').toString('base64')
const js = output.output
  .find((x) => x.type === 'chunk')
  .code.replaceAll('./icon.svg', logo)
  .replace(/<\/script/gi, '<\\/script')
  .replace(/\r\n/g, '\n')
const css = output.output.find((x) => x.fileName.endsWith('.css')).source
const digest = createHash('sha256').update(js).digest('base64')
const legal = readFileSync('public/third-party-notices.txt', 'utf8').replace(/-->/g, '-- >')
const html = `<!doctype html>
<html lang="zh-CN" data-offline="true">
<head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="referrer" content="no-referrer">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'sha256-${digest}'; style-src 'unsafe-inline'; img-src data: blob:; base-uri 'none'; form-action 'none'">
<title>兼职助手 · 离线体验</title><link rel="icon" href="${logo}"><style>${css}</style></head>
<body><div id="root"><div class="loading">请用支持 JavaScript 的新版浏览器打开此文件</div></div>
<script>${js}</script>
<!-- ${legal} --></body></html>`
mkdirSync('offline', { recursive: true })
writeFileSync('offline/兼职助手-离线体验.html', html)
console.log('Offline build completed')

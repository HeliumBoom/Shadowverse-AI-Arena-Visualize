import { build } from 'esbuild'
import { readFile } from 'node:fs/promises'

const { version } = JSON.parse(await readFile('package.json', 'utf8'))
const header = `// ==UserScript==
// @name         SV AiRENA · 可视化对局回放
// @namespace    https://sv-ai-arena.dev/userscripts/svwb-replay
// @version      ${version}
// @description  用官方简中卡图呈现双方场面、手牌和行动记录，支持逐步回放、跳转回合与切回原版。
// @match        https://sv-ai-arena.dev/*
// @run-at       document-end
// @noframes
// @grant        GM_xmlhttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @connect      shadowverse-wb.com
// ==/UserScript==`

await build({
  entryPoints: ['src/main.js'],
  outfile: 'SV-Arena-Replay.user.js',
  banner: { js: header },
  loader: { '.css': 'text' },
  charset: 'utf8',
  format: 'iife',
  target: ['chrome105', 'firefox110'],
  bundle: true,
  logLevel: 'info',
})

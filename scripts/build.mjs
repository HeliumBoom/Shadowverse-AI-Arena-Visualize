import { build } from 'esbuild'
import { readFile } from 'node:fs/promises'

const { version } = JSON.parse(await readFile('package.json', 'utf8'))
const header = `// ==UserScript==
// @name         SV AiRENA · 可视化对局回放
// @namespace    https://sv-ai-arena.dev/userscripts/svwb-replay
// @version      ${version}
// @description  用官方简中卡图呈现双方场面、手牌和行动记录，支持移牌过渡、攻击与效果箭头、逐步回放和切回原版。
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
  // Inline CSS with the same newlines on Windows and Unix. Otherwise
  // esbuild adds a literal \r escape to every line of the userscript.
  plugins: [{
    name: 'inline-css',
    setup(ctx) {
      ctx.onLoad({ filter: /\.css$/ }, async ({ path }) => ({
        loader: 'text', contents: (await readFile(path, 'utf8')).replaceAll('\r\n', '\n'),
      }))
    },
  }],
  charset: 'utf8',
  format: 'iife',
  target: ['chrome105', 'firefox110'],
  bundle: true,
  logLevel: 'info',
})

// Makes the artwork from brand/ and from the game itself: node scripts/artwork.mjs [icons] [logo] [scene]  (npm run artwork).
// Needs `npm install` first (for the font), ImageMagick, and Playwright's headless Chromium or Chrome. See docs/artwork.md.
import { execFileSync, spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createServer } from 'vite'

const ROOT = resolve(import.meta.dirname, '..')
// Everything, or only what's named: icons, logo or scene.
const wanted = (what) => process.argv.length < 3 || process.argv.includes(what)
// What the game does for its picture. Run in the page, where `flicker` is the game.
const POSE = `(() => { const { night } = flicker, still = (x, z) => ({ kind: 'hood', x, z, y: 0, out: 1, wait: 0, lit: 0, sway: x, heading: 0, speed: 0 })
  document.getElementById('hud').style.display = 'none'; night.step = () => {}; night.torch.level = 1; night.speed = 0.6; night.stride = 0.9; night.aim = -0.13
  night.them.list = [still(night.x - 3.1, -5.2), still(night.x + 1.3, -7.6), still(night.x + 6.6, -8.6)] })()`
const cache = join(homedir(), 'Library/Caches/ms-playwright')
const BIN = [process.env.CHROME_BIN, ...(existsSync(cache) ? readdirSync(cache).filter(d => d.startsWith('chromium_headless_shell-')).map(d => join(cache, d, 'chrome-headless-shell-mac-arm64/chrome-headless-shell')) : []), '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(p => p && existsSync(p))
if (!BIN) throw new Error('No Chrome found: set CHROME_BIN')
const profile = mkdtempSync(join(tmpdir(), 'artwork-')), portFile = join(profile, 'DevToolsActivePort')
const chrome = spawn(BIN, ['--headless', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--hide-scrollbars', '--allow-file-access-from-files', 'about:blank'], { stdio: 'ignore' })
const sleep = ms => new Promise(r => setTimeout(r, ms))
const magick = (...args) => execFileSync('magick', args, { cwd: ROOT })

try {
  for (let t = 0; !existsSync(portFile) || !readFileSync(portFile, 'utf8').includes('\n'); t++) {
    if (t > 100) throw new Error('Chrome did not start')
    await sleep(100)
  }
  const port = readFileSync(portFile, 'utf8').split('\n')[0]
  const target = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(t => t.type === 'page')
  const ws = new WebSocket(target.webSocketDebuggerUrl)
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej })
  let id = 0
  const pending = new Map()
  ws.onmessage = ({ data }) => {
    const msg = JSON.parse(data), call = pending.get(msg.id)
    if (!call) return
    pending.delete(msg.id); msg.error ? call.rej(new Error(msg.error.message)) : call.res(msg.result)
  }
  const send = (method, params = {}) => new Promise((res, rej) => { const n = ++id; pending.set(n, { res, rej }); ws.send(JSON.stringify({ id: n, method, params })) })
  const capture = async (file) => { writeFileSync(join(ROOT, file), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64')); console.log(file) }
  /** Takes a picture of a page in brand/, once its script has marked the body as ready. */
  const shot = async (page, file, width, height, transparent = false) => {
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
    await send('Emulation.setDefaultBackgroundColorOverride', transparent ? { color: { r: 0, g: 0, b: 0, a: 0 } } : {})
    const [name, query = ''] = page.split('?')
    await send('Page.navigate', { url: pathToFileURL(join(ROOT, 'brand', name)).href + (query && '?' + query) })
    for (let t = 0; (await send('Runtime.evaluate', { expression: `document.body?.className === 'ready' && location.href.includes(${JSON.stringify(page)})` })).result.value !== true; t++) {
      if (t > 600) throw new Error(`brand/${page} did not load: run npm install first, and check that Chrome can use the graphics card`)
      await sleep(100)
    }
    await sleep(200)
    await capture(file)
  }
  await send('Page.enable')

  // 1. Icons, square and full-bleed: iOS and Android cut their own corners.
  if (wanted('icons')) for (const [name, size] of [['favicon-32', 32], ['apple-touch-icon', 180], ['icon-192', 192], ['icon-512', 512]]) {
    const file = `public/assets/ui/${name}.png`
    await shot('icon.html', file, size, size)
    magick(file, '-alpha', 'off', '-strip', file)
  }

  // 2. The logo, on a transparent background.
  if (wanted('logo')) {
    await shot('logo.html', 'brand/logo.png', 1200, 640, true)
    magick('brand/logo.png', '-define', 'webp:lossless=true', 'public/assets/ui/logo.webp')
  }

  // 3. The game, posing: on its own for games.trovster.com, and with the logo for the social card.
  if (wanted('scene')) {
    const game = await createServer({ root: ROOT, server: { port: 0, host: '127.0.0.1' }, logLevel: 'error' }); await game.listen()
    const pose = async (file, width, height, script) => {
      await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
      await send('Page.navigate', { url: `${game.resolvedUrls.local[0]}?x=30` })
      const run = async (expression) => (await send('Runtime.evaluate', { expression, awaitPromise: true })).result.value
      for (let t = 0; !(await run(`!!window.flicker && document.getElementById('splash').classList.contains('done')`)); t++) { if (t > 300) throw new Error('The game did not start'); await sleep(100) }
      await run(script); await sleep(2500); await capture(file)
    }
    await pose('brand/artwork.png', 2400, 1200, POSE)
    magick('brand/artwork.png', '-quality', '85', 'brand/artwork.webp')
    await pose('brand/card.png', 1200, 630, POSE)
    magick('brand/card.png', '(', 'brand/logo.png', '-resize', '760x', ')', '-geometry', '+400-22', '-composite', '-quality', '88', '-strip', 'public/assets/img/og-image.jpg')
    for (const file of ['artwork', 'card']) rmSync(join(ROOT, `brand/${file}.png`))
    await game.close()
  }
  ws.close()
} finally {
  chrome.kill('SIGKILL')
  rmSync(profile, { recursive: true, force: true, maxRetries: 4 })
}

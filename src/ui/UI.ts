import { STOPS, START, DOOR } from '../sim/World.ts'
import type { Kind } from '../sim/World.ts'
import { clamp } from '../sim/Maths.ts'

export type State = 'loading' | 'title' | 'card' | 'play' | 'panel' | 'end'
const find = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const NS = 'http://www.w3.org/2000/svg'
const svg = (name: string, attributes: Record<string, string | number>, inside = '') => { const e = document.createElementNS(NS, name); for (const [k, v] of Object.entries(attributes)) e.setAttribute(k, String(v)); e.innerHTML = inside; return e }
/** Drawn round their middles, about 18 px across. */
const ICONS: Record<Kind, string> = {
  tent: '<path d="M-9 7L0 -8L9 7ZM0 -8L-2.5 7M0 -8L3 7"/>',
  torch: '<path d="M-9 2.5H0L4 -.5V9L0 6H-9ZM7.5 4.2H10M7 -1L9 -3M7 9.5L9 11.5"/>',
  fire: '<path d="M0 6C-5.5 6-6 1-3.5-2C-2-4-2.500-6-1-9C3-6 2.500-4 3.500-3C6 0 5.500 6 0 6ZM-7 9L7 6.500M7 9L-7 6.500"/>',
  hut: '<path d="M-10 -1L0 -9L10 -1M-7.500 -3V8H7.500V-3M-2 8V2H2V8"/>',
}
const NAMES: Record<Kind, string> = { tent: 'the tent', torch: 'a torch', fire: 'a camp fire', hut: 'the hut' }
const along = (x: number) => clamp((x - START) / (DOOR - START))

const BUTTONS = ['carry', 'begin', 'settings', 'take', 'resume', 'again', 'replay', 'pause', 'light', 'skip-fire', 'skip-end'] as const

export class UI {
  readonly app = find('app')
  readonly play = find('play')
  readonly canvas = find<HTMLCanvasElement>('view')
  readonly button = Object.fromEntries(BUTTONS.map((id) => [id, find<HTMLButtonElement>(id)])) as Record<typeof BUTTONS[number], HTMLButtonElement>
  readonly option = { sound: find<HTMLInputElement>('sound'), steady: find<HTMLInputElement>('steady'), bright: find<HTMLInputElement>('bright') }
  private line = find('line'); private help = find('hint'); private trail = find('trail'); private knobs = [find('walk'), find('point')]
  private dots: { x: number; e: Element }[] = []
  private you = svg('circle', { id: 'you', r: 4 })
  private width = 0
  private x = START
  private until = 0

  constructor() { new ResizeObserver(() => this.draw()).observe(this.trail); this.eyes() }
  get state() { return this.app.dataset.state as State }
  show(state: State) { this.app.dataset.state = state }

  /** A line of the story, for a while. */
  say(text: string, seconds = 5) { this.line.textContent = text; this.line.classList.add('on'); this.until = performance.now() + seconds * 1000 }
  /** How to do something, until it has been done. */
  hint(text = '') { if (text) this.help.textContent = text; this.help.classList.toggle('on', !!text) }
  hinting(text: string) { return this.help.classList.contains('on') && this.help.textContent === text }

  /** Dots from the tent to the hut, with the checkpoints among them. */
  private draw() {
    const w = this.trail.clientWidth; if (!w || w === this.width) return
    this.width = w; const picture = svg('svg', { viewBox: `0 0 ${w} 34`, 'aria-hidden': 'true' }), inset = 14, at = (k: number) => inset + k * (w - inset * 2), stops = STOPS.map((s, i) => ({ ...s, k: i ? along(s.x) : 0 })), small = w < 420, n = Math.round((w - inset * 2) / (small ? 7 : 11)); this.dots = []
    for (let i = 0; i <= n; i++) { const k = i / n; if (stops.some((s) => Math.abs(at(s.k) - at(k)) < (small ? 10.5 : 14.5))) continue; const e = svg('circle', { class: 'dot', cx: at(k), cy: 20, r: small ? 1.2 : 1.6 }); picture.append(e); this.dots.push({ x: k, e }) }
    for (const s of stops) { const e = svg('g', { class: `stop ${s.kind === 'fire' || s.kind === 'hut' ? 'warm' : ''}`, transform: `translate(${at(s.k)} 18) scale(${small ? 0.68 : 1})` }, ICONS[s.kind]); picture.append(e); this.dots.push({ x: s.k, e }) }
    picture.append(this.you); this.trail.replaceChildren(picture); this.walked(this.x)
  }
  walked(x: number) {
    this.x = x; const k = along(x), w = this.width || 1; this.you.setAttribute('cx', String(14 + k * (w - 28))); this.you.setAttribute('cy', '20'); for (const d of this.dots) d.e.classList.toggle('on', d.x <= k + 0.002)
    const value = String(Math.round(k * 100)); if (this.trail.getAttribute('aria-valuenow') !== value) { const next = STOPS.find((s) => s.x > x + 1.6); this.trail.setAttribute('aria-valuenow', value); this.trail.setAttribute('aria-valuetext', `${value}%${next ? `, next is ${NAMES[next.kind]}` : ''}`) }
  }
  /** The button is what you're carrying: an outline when it's out, and solid when it's lit. */
  light(kind: 'torch' | 'flame', lit: boolean) { const { app, button: { light } } = this, name = kind === 'torch' ? 'Torch' : 'Flame'; if (app.dataset.light === kind && light.getAttribute('aria-pressed') === String(lit)) return; app.dataset.light = kind; light.title = `${name} (L)`; light.setAttribute('aria-label', name); light.setAttribute('aria-pressed', String(lit)) }
  /** A circle under each thumb: one walks and one points. */
  sticks(thumbs: readonly ({ x: number; y: number; fromX: number; fromY: number } | undefined)[]) { this.knobs.forEach((knob, i) => { const f = thumbs[i]; knob.classList.toggle('on', !!f); if (!f) return; knob.style.transform = `translate(${f.fromX}px, ${f.fromY}px)`; (knob.firstElementChild as HTMLElement).style.transform = `translate(${clamp(f.x - f.fromX, -58, 58)}px, ${i ? clamp(f.y - f.fromY, -58, 58) : 0}px)` }) }

  /** Eyes in the dark round the card. */
  private eyes() {
    const box = this.app.querySelector('.eyes')!, places = [[9, 30, 11], [88, 24, 9], [80, 72, 14], [34, 90, 8], [94, 52, 7], [5, 57, 6], [70, 12, 6], [30, 10, 5]]
    for (const [x, y, s] of places) { const e = document.createElement('i'); e.style.cssText = `left:${x}%;top:${y}%;--s:${s}px`; box.append(e) }
    let i = 0; setInterval(() => { if (this.state !== 'card') { for (const e of box.children) e.classList.remove('open'); i = 0; return } const all = [...box.children]; if (++i > 2) all[Math.floor(Math.random() * Math.min(all.length, i - 1))]!.classList.toggle('open') }, 900)
  }
  frame() { if (this.until && performance.now() > this.until) { this.until = 0; this.line.classList.remove('on') } }
  tally(seconds: number, caught: number) { const m = Math.floor(seconds / 60), s = Math.floor(seconds % 60); find('tally').textContent = `You walked for ${m} minute${m === 1 ? '' : 's'} and ${s} second${s === 1 ? '' : 's'}. ${caught ? `They caught you ${caught === 1 ? 'once' : caught === 2 ? 'twice' : `${caught} times`}.` : 'They never caught you.'}` }
  /** The panel is for pausing and for settings. */
  panel(paused: boolean, touch: boolean) {
    find('panel-name').textContent = paused ? 'Paused' : 'Settings'; this.button.resume.textContent = paused ? 'Carry on' : 'Back'; this.button.again.hidden = !paused
    find('controls').textContent = touch ? 'Left thumb: walk. Push further to walk quicker.\nRight thumb: point your light.\nTap the torch or the flame: light it, or put it out.' : 'A and D, or the arrow keys: walk. Shift: quicker.\nMouse: point your light. Click the light itself, or L: light it, or put it out.\nSpace: light it. Esc: pause. M: sound.'
  }
}

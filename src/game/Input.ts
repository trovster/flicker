import type { Hands } from '../sim/Night.ts'

interface Finger { x: number; y: number; fromX: number; fromY: number; mouse: boolean; walks: boolean; began: number }
/** How far a thumb goes for a quicker walk, and how far it goes at all, in pixels. */
const DEAD = 12, QUICK = 58
const HELD = 250

/** Keys, a mouse, or two thumbs: the left one walks and the right one points. A tap or a click on the light itself is the switch, or the lighter, and so is L. */
export class Input {
  /** Called with a touch's kind the first time each is used, so that the hints fit. */
  touch = matchMedia('(pointer: coarse)').matches
  private keys = new Set<string>()
  private fingers = new Map<number, Finger>()
  private mouse?: { x: number; y: number }
  private pressed = false
  private toggled = false
  private el: HTMLElement
  /** Whether this is on the light. While it's out it hangs by their side, so anywhere on them will do. */
  private hit = (_: { x: number; y: number }) => false
  /** Where the mouse last clicked it, until it moves away. The arm drops when the light goes out, and the next click there should still find it. */
  private spot?: { x: number; y: number }
  constructor(el: HTMLElement) {
    this.el = el
    const at = (e: PointerEvent) => { const r = el.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top } }
    addEventListener('keydown', (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement).closest?.('dialog, button, input')) return
      if (/^Arrow|^Space$/.test(e.code)) e.preventDefault(); if (/^(Space|KeyE|Enter)$/.test(e.code) && !e.repeat) this.pressed = true; if (e.code === 'KeyL' && !e.repeat) this.toggled = true; this.keys.add(e.code)
      if (/^(ArrowUp|ArrowDown|KeyW|KeyS)$/.test(e.code)) this.mouse = undefined
    })
    addEventListener('keyup', (e) => this.keys.delete(e.code)); addEventListener('blur', () => this.clear())
    el.addEventListener('pointerdown', (e) => {
      const p = at(e), mouse = e.pointerType === 'mouse'; if (mouse && e.button) return
      this.touch = !mouse; this.mouse = mouse ? p : undefined; if (mouse && this.hit(p)) { this.toggled = true; this.spot = p; return }
      this.fingers.set(e.pointerId, { ...p, fromX: p.x, fromY: p.y, mouse, walks: !mouse && p.x < el.clientWidth * 0.45 && ![...this.fingers.values()].some((f) => f.walks), began: performance.now() })
    })
    addEventListener('pointermove', (e) => { const p = at(e), f = this.fingers.get(e.pointerId); if (f) Object.assign(f, p); if (e.pointerType === 'mouse') this.mouse = p })
    for (const type of ['pointerup', 'pointercancel'] as const) addEventListener(type, (e) => { const f = this.fingers.get(e.pointerId); this.fingers.delete(e.pointerId); if (f && !f.mouse && type === 'pointerup' && performance.now() - f.began < HELD && Math.hypot(f.x - f.fromX, f.y - f.fromY) < DEAD && this.hit(f)) this.toggled = true })
  }
  clear() { this.keys.clear(); this.fingers.clear(); this.pressed = this.toggled = false }
  /** The button that does what L does. */
  toggle() { this.toggled = true }
  /** The thumbs, for drawing a stick under each. */
  get thumbs() { const all = [...this.fingers.values()].filter((f) => !f.mouse); return [all.find((f) => f.walks), all.find((f) => !f.walks)] }

  /** `me` and `held` are where you and your light are in the picture, from -1 to 1 each way. */
  read({ me, held }: Record<'me' | 'held', { x: number; y: number }>, { aim, lit }: { aim: number; lit: boolean }, dt: number): Hands {
    const { keys, el } = this, on = (...codes: string[]) => codes.some((c) => keys.has(c)) ? 1 : 0, w = el.clientWidth || 1, h = el.clientHeight || 1, mx = (me.x + 1) / 2 * w, my = (1 - me.y) / 2 * h
    const lx = (held.x + 1) / 2 * w, ly = (1 - held.y) / 2 * h, near = Math.max(this.touch ? 44 : 30, h * 0.045)
    const { mouse, spot } = this, stayed = !!mouse && !!spot && Math.hypot(mouse.x - spot.x, mouse.y - spot.y) < near; if (!stayed) this.spot = undefined
    this.hit = (p) => Math.hypot(p.x - lx, p.y - ly) < near || (!lit && (stayed || (Math.abs(p.x - mx) < near && Math.abs(p.y - my) < h * 0.12))); el.style.cursor = mouse && this.hit(mouse) ? 'pointer' : ''
    // The trees are behind you, so up is away. It's flattened by the view, hence the stretch.
    const towards = (p: { x: number; y: number }) => { const dx = p.x - mx, dy = p.y - my; return Math.hypot(dx, dy) > h * 0.02 ? Math.atan2(dy * 1.7, dx) : undefined }
    let walk = on('ArrowRight', 'KeyD') - on('ArrowLeft', 'KeyA'), quick = !!on('ShiftLeft', 'ShiftRight'), point: number | undefined
    for (const f of this.fingers.values()) {
      if (f.walks) { const d = f.x - f.fromX; if (Math.abs(d) > DEAD) { walk = Math.sign(d); quick ||= Math.abs(d) > QUICK } if (Math.abs(d) > QUICK * 1.4) f.fromX = f.x - Math.sign(d) * QUICK * 1.4 }
      else if (!f.mouse) { const dx = f.x - f.fromX, dy = f.y - f.fromY, d = Math.hypot(dx, dy); if (d > DEAD) point = Math.atan2(dy, dx); if (d > QUICK) { f.fromX = f.x - dx / d * QUICK; f.fromY = f.y - dy / d * QUICK } }
      else { point = towards(f); if (performance.now() - f.began > HELD && !walk) walk = Math.sign(f.x - mx) }
    }
    if (point === undefined && this.mouse) point = towards(this.mouse)
    const lift = on('ArrowDown', 'KeyS') - on('ArrowUp', 'KeyW'); if (lift) point = aim + lift * (Math.cos(aim) >= 0 ? 1 : -1) * 2.4 * dt * 11
    else if (point === undefined && walk && !this.mouse && Math.cos(aim) * walk < 0) point = walk > 0 ? -0.2 : Math.PI + 0.2 // turning round takes the torch with you
    const { pressed: press, toggled: toggle } = this; this.pressed = this.toggled = false; return { walk, quick, aim: point, press, toggle }
  }
}

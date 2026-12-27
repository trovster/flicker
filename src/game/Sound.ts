import { clamp, lerp, smooth } from '../sim/Maths.ts'
import { QUICK, WALK } from '../sim/Night.ts'
import type { Happening, Night } from '../sim/Night.ts'
import type { Thing } from '../sim/Them.ts'
import { BECK, FENCE, FIRST_FIRE, HUT, STOPS, SWING } from '../sim/World.ts'

interface Burst { type?: BiquadFilterType; q?: number; to?: AudioNode; pan?: number; attack?: number; after?: number; /** What the pitch ends at, times what it began at. */ slide?: number }
type Layer = 'wind' | 'low' | 'leaves' | 'fire' | 'flame' | 'beck' | 'hum' | 'dread'
const some = (a: number, b: number) => a + (b - a) * Math.random(), chance = (p: number) => Math.random() < p
/** The notes under each half: low, and never quite at rest. */
const COLD = [73.4, 77.8, 110, 116.5, 146.8, 174.6, 220, 233.1], WARM = [65.4, 69.3, 98, 103.8, 130.8, 155.6, 196, 207.7]

/**
 * Everything is made out of noise and a few tones, and nothing loops that you could notice: each layer is two stretches of noise at different
 * speeds, which wander, and everything else is made up as it goes. When the light goes, so does nearly everything.
 */
export class Sound {
  private c?: AudioContext
  private noise!: AudioBuffer
  private master!: GainNode
  /** What goes quiet in the dark. */
  private world!: GainNode
  /** What's a long way off. */
  private far!: GainNode
  private music!: GainNode
  private layers!: Record<Layer, { gain: AudioParam; tone: AudioParam }>
  private next = { crackle: 0, beat: 0, them: 3, event: 7, chord: 2, wander: 0 }
  /** Where each layer has wandered to, round 1. */
  private drift: Record<Layer, number> = { wind: 1, low: 1, leaves: 1, fire: 1, flame: 1, beck: 1, hum: 1, dread: 1 }
  private said = new Map<string, number>()
  private left = false
  private muted = false
  private hushed = true

  /** Has to be called from inside a tap or a key press, or browsers stay silent. */
  start() {
    if (this.c) { void this.c.resume(); return }
    const c = this.c = new AudioContext(), n = Math.floor(c.sampleRate * 23), fade = 12000; this.noise = c.createBuffer(1, n, c.sampleRate); const d = this.noise.getChannelData(0)
    let b = 0; for (let i = 0; i < n; i++) { b = 0.985 * b + 0.12 * (Math.random() * 2 - 1); d[i] = b } for (let i = 0; i < fade; i++) d[n - fade + i] = lerp(d[n - fade + i]!, d[i]!, i / fade)
    this.master = c.createGain(); this.master.gain.value = 0; const limit = c.createDynamicsCompressor(); this.master.connect(limit).connect(c.destination); this.world = c.createGain(); this.world.connect(this.master)
    // The forest answers: an echo with no walls, only trees.
    const room = c.createConvolver(), length = Math.floor(c.sampleRate * 2.6), answer = c.createBuffer(2, length, c.sampleRate); for (const k of [0, 1]) { const a = answer.getChannelData(k); let v = 0; for (let i = 0; i < length; i++) { const t = i / length; v += (Math.random() * 2 - 1 - v) * lerp(0.5, 0.06, t); a[i] = v * (1 - t) ** 3 * Math.min(1, i / 900) } }
    room.buffer = answer; room.connect(this.master); this.far = c.createGain(); this.far.connect(room); const dry = c.createGain(); dry.gain.value = 0.25; this.far.connect(dry).connect(this.master); this.music = c.createGain(); this.music.gain.value = 0; this.music.connect(room); this.music.connect(this.master)
    const layer = (type: BiquadFilterType, tone: number, q: number, to: AudioNode, source?: OscillatorType, pitch = 50) => {
      const f = c.createBiquadFilter(), g = c.createGain(); f.type = type; f.frequency.value = tone; f.Q.value = q; g.gain.value = 0; f.connect(g).connect(to)
      if (source) for (const k of [1, 1.013]) { const o = c.createOscillator(); o.type = source; o.frequency.value = pitch * k; o.connect(f); o.start() }
      else for (const k of [some(0.72, 0.9), some(1.05, 1.3)]) { const s = c.createBufferSource(), half = c.createGain(); half.gain.value = 0.72; s.buffer = this.noise; s.loop = true; s.playbackRate.value = k; s.connect(half).connect(f); s.start(0, some(0, 22)) }
      return { gain: g.gain, tone: f.frequency }
    }
    this.layers = { wind: layer('bandpass', 260, 0.6, this.world), low: layer('lowpass', 110, 0.7, this.world), leaves: layer('highpass', 2400, 0.3, this.world), fire: layer('lowpass', 420, 0.5, this.world), flame: layer('lowpass', 300, 0.8, this.world), beck: layer('bandpass', 950, 0.7, this.world), hum: layer('bandpass', 1500, 6, this.world, 'sawtooth', 99), dread: layer('lowpass', 170, 0.8, this.master, 'sawtooth', 41) }
    this.level()
  }
  mute(muted: boolean) { this.muted = muted; this.level() }
  /** Silence while the game is paused or out of sight. */
  hush(hushed: boolean) { this.hushed = hushed; this.level() }
  private level() { if (this.c) this.master.gain.setTargetAtTime(this.muted || this.hushed ? 0 : 0.85, this.c.currentTime, 0.08) }

  /** One of several ways to make a sound, but never the same one twice running. */
  private vary(name: string, ways: readonly (() => void)[]) { let i = Math.floor(Math.random() * ways.length); if (i === this.said.get(name)) i = (i + 1) % ways.length; this.said.set(name, i); ways[i]?.() }
  private burst(tone: number, seconds: number, gain: number, { type = 'bandpass', q = 1.2, to = this.world, pan = 0, attack = 0.002, after = 0, slide = 1 }: Burst = {}) {
    const c = this.c!, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), p = c.createStereoPanner(), t = c.currentTime + after; s.buffer = this.noise; s.playbackRate.value = some(0.85, 1.2); f.type = type; f.frequency.setValueAtTime(tone, t); f.frequency.exponentialRampToValueAtTime(tone * slide, t + seconds); f.Q.value = q; p.pan.value = clamp(pan, -1, 1)
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + seconds); s.connect(f).connect(g).connect(p).connect(to); s.start(t, some(0, 20), seconds + 0.05)
  }
  /** A note that swells and dies away. */
  private tone(pitch: number, seconds: number, gain: number, { to = this.far, pan = 0, attack = 0.02, after = 0, slide = 1, type = 'sine' }: Omit<Burst, 'type' | 'q'> & { type?: OscillatorType } = {}) {
    const c = this.c!, o = c.createOscillator(), g = c.createGain(), p = c.createStereoPanner(), t = c.currentTime + after; o.type = type; o.frequency.setValueAtTime(pitch, t); o.frequency.exponentialRampToValueAtTime(pitch * slide, t + seconds); p.pan.value = clamp(pan, -1, 1)
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + seconds); o.connect(g).connect(p).connect(to); o.start(t); o.stop(t + seconds + 0.05)
  }
  private thump(gain: number, from = 62, seconds = 0.22, after = 0, to: AudioNode = this.master) { this.tone(from, seconds, gain, { to, attack: 0.012, after, slide: 0.52 }) }
  private click(gain: number, after = 0) { this.burst(some(2400, 2900), 0.02, gain, { q: 3, to: this.master, after }); this.burst(some(800, 1000), 0.03, gain * 0.7, { q: 2, to: this.master, after: after + 0.012 }) }
  /** The tent being unzipped, slowly, from outside. */
  zip() { if (this.c) for (let i = 0; i < 46; i++) this.burst(1500 + i * 38, 0.022, 0.5, { q: 4, to: this.master, pan: -0.5, after: 0.5 + i * 0.05 + (i > 25 ? 0.7 : 0) }) }

  /** Heel, then toe, and whatever is underneath: boards, wet ground, needles, or dead leaves. */
  private step(night: Night) {
    const { x } = night, off = Math.abs(x - BECK), wood = off < 3.6 || (night.phase === 'ending' && night.since > ENDING_STEPS), loud = lerp(0.72, 1.05, smooth(WALK, QUICK, night.speed)) * some(0.75, 1.15), dry = smooth(150, 260, x), pan = (this.left = !this.left) ? -0.12 : 0.12
    if (wood) { const board = 118 + 70 * Math.abs(Math.sin(Math.floor(x * 3) * 12.9)); this.thump(0.3 * loud, board, 0.13, 0, this.world); this.burst(board * some(2.6, 3.4), 0.07, 0.5 * loud, { pan, q: 2 }); this.burst(some(700, 1100), 0.04, 0.2 * loud, { pan, after: 0.07 }); if (chance(0.22)) this.creak(0.05, 0.16, this.world); return }
    this.burst(some(105, 160), 0.1, 0.5 * loud, { type: 'lowpass', pan })
    const heel = some(0.05, 0.1); if (off < 7) { this.burst(some(500, 800), 0.16, 0.45 * loud, { pan, q: 2, slide: some(1.4, 2.2), attack: 0.03 }); this.burst(some(260, 380), 0.09, 0.3 * loud, { pan, after: heel }); return }
    for (let i = 0, n = 1 + Math.floor(some(1, 3 + 3 * dry)); i < n; i++) this.burst(lerp(some(420, 900), some(1500, 3600), dry * Math.random()), some(0.04, 0.12), loud * some(0.12, 0.42), { pan: pan + some(-0.1, 0.1), after: i ? some(0, heel * 1.6) : 0, q: some(0.7, 1.8), slide: some(0.6, 1.2) })
    if (chance(0.045)) this.burst(some(1700, 2800), some(0.03, 0.06), 0.8, { q: 3, pan }) // a twig
    if (chance(0.07)) this.burst(some(900, 1600), 0.3, 0.13, { attack: 0.12, pan, q: 0.8 }) // your sleeve
  }

  hear(what: Happening, night: Night) {
    if (!this.c) return
    const m = this.master, torch = night.carrying === 'torch'
    switch (what) {
      case 'step': this.step(night); break
      case 'click': case 'empty': this.click(some(0.7, 1)); break
      case 'off': this.click(0.8); break
      case 'doused': this.burst(1400, 0.5, 0.9, { to: m, slide: 0.35, attack: 0.02 }); this.burst(4200, 0.8, 0.25, { to: m, slide: 0.6, attack: 0.05 }); break
      case 'lit': if (torch) this.click(1.2); else this.burst(some(280, 380), some(0.6, 0.9), 1.5, { type: 'lowpass', attack: 0.15, to: m }); break
      case 'shudder': if (torch) for (const t of [0, 0.36, 0.74, 1.1, 1.46, 1.82]) { this.burst(some(2800, 4000), some(0.025, 0.05), some(0.45, 0.8), { q: 6, to: m, after: t }); this.burst(some(1200, 1800), some(0.1, 0.24), 0.22, { q: 9, to: m, after: t + 0.02 }) } else this.burst(some(550, 850), 2, 0.5, { attack: 0.4, slide: 0.4, to: m }); break
      case 'cut': this.click(0.7); this.thump(0.5, some(44, 52), 0.5); break
      case 'spark': case 'catch': this.burst(some(3300, 4400), some(0.07, 0.11), 1.6, { q: 1.4, to: m, slide: some(0.5, 0.75) }); this.burst(some(4700, 5800), 0.03, 1, { to: m, after: some(0.04, 0.07) }); if (what === 'catch') this.burst(500, 0.9, 0.9, { type: 'lowpass', attack: 0.3, to: m }); break
      case 'blown': this.burst(600, 0.35, 1.8, { to: m, slide: 0.3 }); this.thump(0.5, 48, 0.5, 0.15); break
      case 'gust': { const from = chance(0.5) ? -0.8 : 0.8; this.burst(some(340, 520), 3.3, some(1.3, 1.9), { attack: some(1.2, 1.6), q: some(0.5, 1), slide: some(1.2, 1.8), pan: from }); this.burst(some(2200, 3200), 2.8, 0.35, { attack: 1.5, q: 0.5, pan: -from }); break }
      case 'reached': case 'flame': this.burst(night.stop >= FIRST_FIRE ? 380 : 2600, 1.2, 0.7, { type: 'lowpass', attack: 0.3 }); for (const [i, k] of [1, 1.5, 2].entries()) this.tone((night.stop >= FIRST_FIRE ? 130.8 : 146.8) * k, 5 - i, 0.09, { to: this.music, attack: 0.8, after: i * 0.45 }); break
      case 'dead': this.thump(0.8, 40, 1.4, 2.2); break
      case 'caught': this.breath(-0.6, 1.5, 0.1); this.breath(0.6, 1.3, 0.5); this.thump(1.1, 52, 1.1, 0.9); break
      case 'door': for (const t of [0.6, 0.95, 1.3]) { this.thump(0.9, 170, 0.12, t); this.burst(300, 0.07, 1.4, { type: 'lowpass', to: m, after: t }) } this.creak(2.6, 1); this.creak(6.7, 0.5); this.thump(1, 95, 0.25, 7.25); break
      case 'over': break
    }
  }

  private breath(pan: number, gain: number, after = 0) { const high = some(520, 720), long = some(0.6, 1); this.burst(high, long, gain, { q: 1.6, to: this.master, pan, attack: long * 0.45, after, slide: some(1.15, 1.45) }); this.burst(high * 0.7, long * 1.35, gain * 0.8, { q: 1.6, to: this.master, pan, attack: 0.3, after: after + long * some(1, 1.4), slide: some(0.55, 0.8) }) }
  private skitter(pan: number, gain: number, pitch = some(1300, 2600), gap = some(0.022, 0.05)) { let t = 0; for (let i = 0, n = Math.floor(some(4, 13)); i < n; i++) { this.burst(pitch * some(0.8, 1.35), 0.028, gain * some(0.4, 1), { q: 5, to: this.master, pan: pan + i * 0.02, after: t }); t += gap * some(0.7, 1.6) } }
  private creak(after: number, gain: number, to: AudioNode = this.master, pan = 0) { let t = after; const pitch = some(230, 420), up = some(-8, 16); for (let i = 0, n = Math.floor(some(9, 20)); i < n; i++) { this.burst(pitch + i * up + some(0, 60), 0.05, gain * some(0.5, 1), { q: 12, to, after: t, pan }); t += some(0.045, 0.085) } }
  private hood(pan: number, loud: number) {
    const m = this.master; this.vary('hood', [
      () => this.breath(pan, 0.15 + 0.75 * loud),
      () => { let t = 0; for (let i = 0, n = Math.floor(some(5, 12)); i < n; i++) { const s = some(0.05, 0.17); this.burst(some(1800, 5200), s, (0.1 + 0.35 * loud) * some(0.4, 1), { q: some(2, 6), to: m, pan, attack: s * 0.4, after: t, slide: some(0.6, 1.6) }); t += s * some(0.7, 1.5) } }, // whispering
      () => { for (const k of [1, 1.06, 1.5]) this.tone(some(66, 78) * k, some(2.4, 3.6), 0.05 + 0.13 * loud, { to: m, pan, attack: 1, slide: some(0.88, 1.04), type: 'triangle' }) }, // humming
      () => this.burst(some(320, 560), some(1.3, 2.4), 0.2 + 0.6 * loud, { q: 0.8, to: m, pan, attack: some(0.4, 0.9), slide: some(0.5, 0.9) }), // cloth, dragging
      () => { this.burst(some(700, 950), 0.5, 0.2 + 0.7 * loud, { q: 3, to: m, pan, attack: 0.42, slide: 1.7 }) }, // a breath in, and nothing after it
    ])
  }
  private long(pan: number, loud: number, high: boolean) {
    const m = this.master, scrape = () => { let t = 0; for (let i = 0; i < 3; i++) { this.burst(some(900, 1500), some(0.15, 0.3), 0.15 + 0.6 * loud, { q: 4, to: m, pan, attack: 0.06, after: t, slide: some(1.2, 1.9) }); t += some(0.22, 0.5) } }
    if (high) { scrape(); return }
    this.vary('long', [
      () => this.skitter(pan, 0.3 + 1.1 * loud), () => this.skitter(pan, 0.25 + 0.9 * loud, some(700, 1100), some(0.06, 0.11)), scrape,
      () => { let t = 0; for (let i = 0, n = Math.floor(some(3, 8)); i < n; i++) { this.tone(some(900, 1900), 0.035, 0.05 + 0.16 * loud, { to: m, pan, attack: 0.004, after: t, slide: some(0.5, 0.8), type: 'square' }); t += some(0.05, 0.19) } }, // chittering
      () => { this.burst(some(150, 230), some(0.9, 1.6), 0.3 + 1.1 * loud, { q: 5, to: m, pan, attack: 0.2, slide: some(0.6, 0.85) }); this.skitter(pan, 0.2 + 0.4 * loud, 420, 0.034) }, // a rattle, low in the throat
    ])
  }

  /** Things in the forest that are nothing to do with you. Probably. */
  private event(x: number, caught: boolean) {
    const { far } = this, pan = some(-1, 1), g = some(0.5, 1), cold = x < STOPS[FIRST_FIRE]!.x, ways: (() => void)[] = [
      () => this.creak(0, 0.7 * g, far, pan),
      () => { this.burst(some(1400, 2100), 0.06, 1.8 * g, { q: 3, pan, to: far }); if (chance(0.5)) this.burst(some(900, 1500), 0.1, 1.2 * g, { q: 2, pan, to: far, after: some(0.12, 0.5) }) }, // a branch
      () => { this.thump(0.9 * g, some(60, 90), 0.4, 0, far); for (let i = 0; i < 5; i++) this.burst(some(700, 2400), some(0.1, 0.3), 0.5 * g, { to: far, pan, after: some(0, 0.6) }) }, // something falls
      () => { const n = chance(0.5) ? 2 : 3, gap = some(0.32, 0.6), pitch = some(170, 300); for (let i = 0; i < n; i++) { this.tone(pitch, 0.16, 0.5 * g, { pan, after: i * gap, slide: 0.8, type: 'triangle' }); this.burst(pitch * 4, 0.04, 0.8 * g, { to: far, pan, after: i * gap }) } }, // knocking on wood
      () => this.burst(some(190, 330), some(2.5, 4.5), 0.8 * g, { to: far, pan, q: some(5, 9), attack: some(1, 1.8), slide: some(0.75, 1.35) }), // a moan in the trees
      () => { for (let i = 0; i < 9; i++) this.burst(some(500, 900), 0.06, 0.8 * g * (1 - i / 11), { to: far, pan: pan + i * 0.09 * (pan > 0 ? -1 : 1), after: i * some(0.085, 0.1), attack: 0.02 }) }, // wings
      () => { let t = 0; for (let i = 0; i < 4; i++) { this.burst(some(400, 700), 0.13, 0.6 * g, { to: far, pan, after: t }); t += some(0.42, 0.6) } }, // footsteps that aren't yours
    ]
    if (cold) ways.push(() => { const p = some(330, 400); this.tone(p, 0.35, 0.3 * g, { pan, attack: 0.06, slide: 0.96 }); this.tone(p * 0.98, 0.9, 0.36 * g, { pan, attack: 0.1, after: 0.62, slide: 0.86 }) }, () => { const p = some(560, 700); for (let i = 0; i < 2; i++) this.tone(p, 0.3, 0.2 * g, { pan, attack: 0.03, after: i * 0.42, slide: 1.5 }) }) // owls
    else ways.push(() => { const p = some(262, 330); for (const [i, k] of [1, 1.189, 1.122, 0.944].entries()) this.tone(p * k, 0.95, 0.15 * g, { pan, attack: 0.18, after: i * some(0.62, 0.7), slide: some(0.985, 1.01) }) }) // somebody humming
    if (x > FENCE[0] - 4 && x < FENCE[1] + 4) ways.push(() => { for (let i = 0; i < 3; i++) this.tone(some(1700, 2600), 0.5, 0.06 * g, { pan, after: some(0, 0.7) }) })
    if (Math.abs(x - SWING) < 14) { const side = (SWING - x) / 8; for (let i = 0; i < 4; i++) ways.push(() => { this.creak(0, 0.7, far, side); this.creak(1.8, 0.5, far, side) }) }
    if (x > 324 && x < 349) for (let i = 0; i < 3; i++) ways.push(() => { for (let k = 0; k < 7; k++) this.burst(some(700, 1500), 0.04, 0.9 * g, { q: 6, to: far, pan, after: some(0, 1.1) }) }) // sticks, knocking together
    if (!caught) this.vary('event', ways)
  }

  /** Every frame. */
  air(night: Night, t: number) {
    const { c, layers, next, drift } = this; if (!c || this.muted || this.hushed) return
    const now = c.currentTime, { x, wind, level, them } = night, to = (p: AudioParam, v: number, s = 0.3) => p.setTargetAtTime(v, now, s), fiery = night.carrying === 'flame', caught = night.phase === 'caught', walking = night.phase === 'walking'
    const fire = STOPS.reduce((most, s) => s.kind === 'fire' ? Math.max(most, smooth(15, 1, Math.abs(x - s.x))) : most, 0), near = smooth(9, 1.4, night.nearest), dark = 1 - smooth(0.1, 0.5, level)
    if (t > next.wander) { next.wander = t + some(0.7, 2.2); const k = (Object.keys(drift) as Layer[])[Math.floor(Math.random() * 8)]!; drift[k] = some(0.55, 1.5) }
    to(layers.wind.gain, (0.12 + wind * 1.05) * drift.wind, wind > 0.3 ? 0.3 : 1.4); to(layers.wind.tone, (200 + wind * 460) * lerp(1, drift.low, 0.5), 1.2); to(layers.low.gain, 0.22 * drift.low, 1.8); to(layers.leaves.gain, 0.045 * drift.leaves + wind * 0.45, 0.8); to(layers.leaves.tone, 2400 * drift.leaves, 1.5)
    to(layers.fire.gain, fire * 0.34 * drift.fire, 0.25); to(layers.fire.tone, 420 * drift.flame, 0.6); to(layers.flame.gain, fiery ? level * (0.3 + 0.8 * wind) * drift.flame : 0, 0.15); to(layers.beck.gain, 0.6 * smooth(20, 1, Math.abs(x - BECK)) * lerp(1, drift.beck, 0.4), 0.5); to(layers.beck.tone, 950 * lerp(1, drift.beck, 0.6), 0.9)
    to(layers.hum.gain, !fiery && level > 0.05 ? 0.005 + (night.torch.state === 'failing' ? 0.03 : 0) : 0, 0.04); to(layers.dread.gain, caught ? 0 : 0.05 * near + 0.025 * dark * (x > 13 ? 1 : 0), 0.7); to(layers.dread.tone, (90 + 190 * near) * drift.dread, 0.8); to(this.world.gain, caught ? 0.03 : 0.10 + 0.9 * smooth(0.02, 0.6, level), dark > 0.5 ? 0.05 : 0.3); to(this.music.gain, caught ? 0 : 0.8 - 0.45 * dark, 0.8)
    // Embers pop in flurries, with gaps between.
    if (t > next.crackle) { const loud = Math.max(fire, fiery ? 0.18 * level : 0), flurry = chance(0.35); next.crackle = t + (flurry ? some(0.01, 0.07) : some(0.12, 0.75)); if (loud > 0.04) { this.burst(some(1100, 4600), some(0.012, 0.045), loud * some(0.15, 1.5), { q: some(1, 4), pan: some(-0.25, 0.25) }); if (fire > 0.3 && chance(0.025)) { this.thump(0.3 * fire, some(80, 130), 0.18, 0, this.world); this.burst(1800, 0.9, 0.25 * fire, { attack: 0.1, slide: 0.5 }) } } }
    if (near > 0.05 && t > next.beat && walking) { next.beat = t + lerp(1.2, 0.55, near) * some(0.95, 1.05); this.thump(0.5 * near, some(58, 64)); this.thump(0.35 * near, some(54, 60), 0.2, some(0.17, 0.21)) }
    if (t > next.event) { next.event = t + some(6, 19); if (walking) this.event(x, caught) }
    if (t > next.chord) { // Two or three notes, a long way apart.
      next.chord = t + some(9, 21); const notes = x < STOPS[FIRST_FIRE]!.x ? COLD : WARM, base = Math.floor(some(0, 3)); if (walking) for (let i = 0, n = chance(0.4) ? 3 : 2; i < n; i++) { const p = notes[Math.min(7, base + i * 2 + (chance(0.5) ? 1 : 0))]!, s = some(6, 11); for (const k of [1, 1.004]) this.tone(p * k, s, some(0.03, 0.055), { to: this.music, attack: s * some(0.3, 0.5), after: i * some(0.4, 2.4), pan: some(-0.5, 0.5), type: chance(0.3) ? 'triangle' : 'sine' }) }
      if (chance(0.3) && Math.abs(x - HUT.x) > 8) { const p = notes[5 + Math.floor(some(0, 3))]! * 2; this.tone(p, 3.5, 0.035, { attack: 0.01, after: some(2, 5), pan: some(-0.8, 0.8) }) }
    }
    if (t > next.them && walking) {
      const heard: Thing[] = them.list.filter((q) => q.out > 0.2 && Math.hypot(q.x - x, q.z) < 12), q = heard[Math.floor(Math.random() * heard.length)]; next.them = t + (dark > 0.5 ? some(0.7, 2.6) : some(2.4, 6.5))
      if (q) { const loud = smooth(13, 2, Math.hypot(q.x - x, q.z)), pan = (q.x - x) / 6; if (q.kind === 'hood') this.hood(pan, loud); else this.long(pan, loud, q.y > 0) }
    }
  }
}
/** When your feet reach the hut's steps, in seconds from the door. */
const ENDING_STEPS = 4

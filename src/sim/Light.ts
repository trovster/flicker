import { clamp, lerp, smooth } from './Maths.ts'
import type { Random } from './Maths.ts'

/**
 * Both lights fail, and a game that flickers can hurt people with photosensitive epilepsy. So brightness turns round at most three times in
 * any second, and takes at least FADE seconds to go all the way, whatever the rules or the player do. `tests/night.test.mjs` checks it. With `steady`, a light only ever sinks slowly.
 */
export const FADE = 0.1
/** When each part of the shudder starts, how bright it heads for, and when the light has gone. */
const SHUDDER = [[0, 0.45], [0.36, 0.95], [0.74, 0.3], [1.1, 0.8], [1.46, 0.2], [1.82, 0.55], [2.18, 0]] as const, STEADY = [[0, 0.45], [2.18, 0]] as const
export const WARNING = 2.18
/** How bright a failing light is heading for, this long after it starts. */
export const fading = (t: number, steady: boolean) => { let to = 1; for (const [at, level] of steady ? STEADY : SHUDDER) if (t >= at) to = level; return to }

export type Moment = 'shudder' | 'cut' | 'off' | 'doused' | 'click' | 'lit' | 'empty' | 'spark' | 'catch' | 'blown'
export interface Around { quick: boolean; /** Beside a checkpoint, where lights don't fail. */ safe: boolean; steady: boolean; /** 0 to 1. */ wind: number; /** Standing still, with a hand round the flame. */ sheltered: boolean }

/** Brightness that waits rather than turn round a fourth time in a second. */
abstract class Glow {
  /** How bright it is, 0 to 1. */
  level = 0
  private time = 0
  /** When it last turned round, three times over. Anything under a twentieth isn't a turn. */
  private turns = [-1, -1, -1]
  private way = -1
  private end = 0
  protected shine(to: number, by: number, dt: number) {
    this.time += dt; let next = this.level + clamp(to - this.level, -by, by)
    if ((next - this.end) * this.way >= 0) this.end = next
    else if (Math.abs(next - this.end) > 0.05) {
      if (this.time - this.turns[0]! <= 1.04) next = this.end - this.way * 0.05
      else { this.turns.shift(); this.turns.push(this.time); this.way = -this.way; this.end = next }
    }
    this.level = next
  }
}

/** Cold, bright and narrow. It shudders, cuts out, and stays out until it's switched back on. */
export class Torch extends Glow {
  state: 'off' | 'on' | 'failing' | 'dead' = 'off'
  /** What's left in the battery, 0 to 1. Fresh ones come with each torch you find. */
  charge = 1
  private next = 11
  private t = 0
  private clicks = 0
  private last = false
  private random: Random
  constructor(random: Random) { super(); this.random = random }

  step(dt: number, { quick, safe, steady }: Around): Moment | undefined {
    let said: Moment | undefined, to = 0
    if (this.state === 'on') {
      to = lerp(0.62, 1, smooth(0, 0.7, this.charge))
      if (!safe) { this.charge = Math.max(0, this.charge - dt / (quick ? 38 : 55)); this.next -= dt * (quick ? 1.4 : 1); if (this.next <= 0) { this.fail(); said = 'shudder' } }
    } else if (this.state === 'failing') {
      this.t += dt; to = fading(this.t, steady)
      if (this.t >= WARNING) { this.state = this.last ? 'dead' : 'off'; this.clicks = 0; said = 'cut' }
    }
    this.shine(to, dt / (steady ? 0.8 : this.state === 'on' ? 0.16 : FADE), dt)
    return said
  }
  private fail() { this.state = 'failing'; this.t = 0 }
  press(): Moment | undefined {
    if (this.state === 'dead') return 'empty'
    if (this.state !== 'off') return
    // A tired battery needs a second knock.
    if (++this.clicks < (this.charge < 0.35 ? 2 : 1)) return 'click'
    this.state = 'on'; this.next = lerp(9, 17, this.charge) * lerp(0.85, 1.15, this.random()); return 'lit'
  }
  /** The switch, for when you'd rather not be seen. */
  toggle(): Moment | undefined { if (this.state !== 'on' && this.state !== 'failing') return this.press(); this.state = this.last ? 'dead' : 'off'; this.clicks = 0; return 'off' }
  refill() { this.charge = 1; this.next = Math.max(this.next, 9) }
  /** The last time it fails. */
  die() { if (this.last) return; this.last = true; if (this.state === 'on') this.fail(); else if (this.state === 'off') this.state = 'dead' }
}

/** The lighter sparks this often, takes on the last of these, and then the flame needs this long to catch. */
const SPARK = 0.46, SPARKS = 3, TAKES = SPARK * (SPARKS - 1), CATCH = 0.9
/** Warm, and all round you, but it burns down and the wind puts it out. One press lights it, as with the torch, but the lighter takes far longer than a switch. */
export class Flame extends Glow {
  state: 'out' | 'catching' | 'lit' | 'failing' = 'out'
  /** What's left to burn, 0 to 1. */
  fuel = 1
  /** The lighter's spark, 1 fading to 0. Tiny: it lights a hand, not a forest. */
  glint = 0
  private t = 0
  private since = 9
  private bare = 0
  step(dt: number, { quick, safe, steady, wind, sheltered }: Around): Moment | undefined {
    let said: Moment | undefined, to = 0
    this.since += dt; this.glint = Math.max(0, this.glint - dt * 5)
    if (this.state === 'catching') {
      const before = Math.floor(this.t / SPARK); this.t += dt; const now = Math.floor(this.t / SPARK); if (now > before && now < SPARKS) { this.glint = 1; said = now === SPARKS - 1 ? 'catch' : 'spark' }
      to = 0.5 * Math.max(0, this.t - TAKES) / CATCH; if (this.t >= TAKES + CATCH) { this.state = 'lit'; this.fuel = 1; this.bare = 0; said = 'lit' }
    }
    else if (this.state === 'lit' || this.state === 'failing') {
      if (safe) { this.fuel = Math.min(1, this.fuel + dt * 0.5); if (this.state === 'failing' && fading(this.t, steady) > 0.5) this.state = 'lit' } else this.fuel = Math.max(0, this.fuel - dt / (quick ? 21 : 30))
      to = lerp(0.42, 1, smooth(0, 0.75, this.fuel)) * (1 - 0.4 * wind * (sheltered ? 0.25 : 1))
      if (this.state === 'lit' && this.fuel <= 0.02 && !safe) { this.state = 'failing'; this.t = 0; said = 'shudder' }
      if (this.state === 'failing') { this.t += dt; to *= fading(this.t, steady); if (this.t >= WARNING) { this.out(); said = 'cut' } }
      this.bare = wind > 0.8 && !sheltered && !safe ? this.bare + dt : 0
      if (this.bare > 0.4) { this.out(); said = 'blown' }
    }
    this.shine(to, dt / (this.state === 'lit' || this.state === 'catching' ? 0.5 : steady ? 0.8 : FADE * 1.5), dt)
    return said
  }
  private out() { this.state = 'out' }
  press(): Moment | undefined {
    if (this.state !== 'out') return
    this.state = 'catching'; this.t = this.since = 0; this.glint = 1; return 'spark'
  }
  /** Puts it out, or strikes the lighter if it's out already. Another press while it's catching, or just after, doesn't put it straight back out. */
  toggle(): Moment | undefined { if (this.state === 'out') return this.press(); if (this.since < TAKES + CATCH + 0.8) return; this.out(); return 'doused' }
  light() { this.state = 'lit'; this.fuel = 1; this.bare = 0 }
}

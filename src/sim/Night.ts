import { Flame, Torch } from './Light.ts'
import type { Around, Moment } from './Light.ts'
import { clamp, ease, lerp, rng, smooth, turn } from './Maths.ts'
import type { Random } from './Maths.ts'
import { REACH, Them, safeAt } from './Them.ts'
import type { Light } from './Them.ts'
import { DOOR, FIRST_FIRE, LAST_OF_THE_BATTERY, START, STOPS, SWING, forest } from './World.ts'
import type { Trunk } from './World.ts'

/** Metres a second. Quick is only a quicker walk: nobody runs in the dark. */
export const WALK = 1.05, QUICK = 1.65
/** How many hoods and long ones each stretch has, from the checkpoint it starts at. */
const COMPANY: readonly (readonly [hoods: number, longs: number])[] = [[2, 0], [3, 0], [4, 0], [4, 0], [0, 2], [0, 3], [2, 3], [0, 0]]
/** How long the torch's switch stops you for. The lighter does for as long as the flame takes to catch. */
const FUMBLE = 0.7
/** A gust: how long it takes to build, blows and drops. */
const GUST = { rise: 1.3, blow: 1.3, fall: 0.9 }, GUSTS = GUST.rise + GUST.blow + GUST.fall
/** How long being caught lasts, and when you wake. */
export const CAUGHT = { black: 1.9, wake: 3.1 }
/** The ending, in seconds from the door. */
export const ENDING = { knock: 0.6, open: 2.6, shut: 7.3, shudder: 9.8, out: 12, eyes: 13.2, over: 17.3 }

export interface Hands { walk: number; quick: boolean; /** Which way to point the torch, if it's being pointed. 0 is on along the path, and minus a quarter turn is into the trees. */ aim?: number; press: boolean; /** The switch: off if it's lit. */ toggle?: boolean }
export type Happening = Moment | 'step' | 'reached' | 'flame' | 'gust' | 'dead' | 'caught' | 'wake' | 'door' | 'over'

export class Night {
  readonly trunks: Trunk[]
  readonly them: Them
  torch: Torch
  flame = new Flame()
  x = START
  speed = 0
  facing = 1
  /** Radians through each pair of steps. */
  stride = 0
  aim = -0.3
  /** 0 to 1, standing still with a hand round the flame. */
  shelter = 0
  wind = 0.12
  /** The last checkpoint you reached. */
  stop: number
  phase: 'walking' | 'caught' | 'ending' | 'over' = 'walking'
  /** Seconds since the phase began. */
  since = 0
  time = 0
  caught = 0
  /** How far off the nearest thing you could see is. */
  nearest = 99
  steady = false
  readonly happened: Happening[] = []
  /** Seconds left of standing still over the switch. */
  private fumble = 0
  private gustAt = 0
  private nextGust = 6
  private woken = false
  private random: Random

  constructor(seed = 7, stop = 0, trunks = forest(seed)) {
    this.random = rng(seed); this.trunks = trunks; this.them = new Them(this.trunks, this.random); this.torch = new Torch(this.random); this.stop = stop
    this.wake(); if (stop) this.torch.press()
  }
  get carrying(): Light['kind'] { return this.stop >= FIRST_FIRE ? 'flame' : 'torch' }
  get level() { return this.carrying === 'torch' ? this.torch.level : this.flame.level }
  get lit() { const { state } = this.carrying === 'torch' ? this.torch : this.flame; return state === 'on' || state === 'lit' || state === 'failing' }
  /** How far a flame keeps them off. */
  get reach() { return 1.3 + 3.9 * this.flame.level }
  get home() { return safeAt(this.x) }
  /** 0 to 1, tent to hut. */
  get progress() { return clamp((this.x - START) / (DOOR - START)) }

  private wake() {
    this.x = this.stop ? STOPS[this.stop]!.x + 1.7 : START; this.speed = 0; this.facing = 1; this.wind = 0.12; this.gustAt = 0; this.nextGust = this.stop === FIRST_FIRE ? 3 : 6
    this.torch = new Torch(this.random); if (this.stop || this.time) this.torch.press()
    this.flame.light(); this.them.gather(...COMPANY[this.stop]!, this.x)
  }

  step(dt: number, hands: Hands) {
    this.since += dt; const { happened } = this
    if (this.phase === 'over') return
    if (this.phase === 'ending') { this.end(dt); return }
    if (this.phase === 'caught') {
      this.torch.level = this.flame.level = Math.max(0, this.level - dt * 6); this.speed = 0
      for (const t of this.them.list) t.out = clamp(t.out + dt * 3)
      if (this.since > CAUGHT.black && !this.woken) { this.woken = true; this.wake(); happened.push('wake') }
      if (this.since > CAUGHT.wake) this.go('walking')
      return
    }
    this.time += dt
    const mine = this.carrying === 'torch' ? this.torch : this.flame
    const tell = (said?: Moment) => { if (said) happened.push(said); if (said === 'spark' || said === 'catch') this.them.flinch(this.x) }
    this.fumble -= dt; if (hands.press || hands.toggle) { const said = hands.toggle ? mine.toggle() : mine.press(); tell(said); if (said === 'lit' || said === 'click') this.fumble = FUMBLE }
    // Nobody walks on while they're seeing to their light.
    const go = this.fumble > 0 || (mine === this.flame && this.flame.state === 'catching') ? 0 : Math.sign(hands.walk), quick = hands.quick && !!go, home = this.home
    this.speed = ease(this.speed, go ? (quick ? QUICK : WALK) : 0, 8, dt); if (this.speed < 0.02 && !go) this.speed = 0; if (go) this.facing = go
    this.x = Math.max(1.5, this.x + this.facing * this.speed * dt)
    this.pace(dt)
    if (hands.aim !== undefined) this.aim += turn(this.aim, hands.aim) * (1 - Math.exp(-11 * dt))
    this.shelter = ease(this.shelter, this.speed < 0.25 && !go ? 1 : 0, go ? 12 : 8, dt)
    this.blow(dt, home)

    const around: Around = { quick, safe: home, steady: this.steady, wind: this.wind, sheltered: this.shelter > 0.5 }
    if (this.stop === FIRST_FIRE - 1 && this.x > LAST_OF_THE_BATTERY && this.torch.state !== 'dead' && this.torch.state !== 'failing') { this.torch.die(); this.lastOf(); happened.push('dead') }
    tell(mine.step(dt, around))

    const light: Light = { x: this.x, kind: this.carrying, on: this.level > (this.carrying === 'torch' ? 0.3 : 0.12), aim: this.aim, reach: this.reach }
    this.nearest = this.them.step(dt, light, this.x > 13)
    if (this.nearest < REACH && !home) { this.caught++; this.woken = false; this.them.close(this.x); this.go('caught'); happened.push('caught'); return }

    const next = STOPS[this.stop + 1]
    if (next && next.kind !== 'hut' && this.x > next.x - 1.6) {
      this.stop++; happened.push('reached'); this.torch.refill()
      if (this.stop === FIRST_FIRE) { this.flame.light(); happened.push('flame'); this.nextGust = 3 }
      this.them.gather(...COMPANY[this.stop]!, this.x + 6)
    }
    if (this.x >= DOOR) { this.x = DOOR; this.go('ending'); this.facing = 1; happened.push('door') }
  }
  /** One foot after the other. Quicker steps are longer ones. */
  private pace(dt: number) { const before = Math.floor(this.stride / Math.PI); this.stride += this.speed * dt * lerp(6.2, 5, smooth(WALK, QUICK, this.speed)); if (Math.floor(this.stride / Math.PI) !== before) this.happened.push('step') }
  /** Once the battery is dead they all come after you, from far enough back that nobody who keeps walking is caught. */
  private lastOf() { this.them.hunting = true; this.them.list.forEach((t, i) => Object.assign(t, { x: this.x - 4.5 - i * 1.3, z: -7.5 - (i % 2) * 2.5, y: 0, out: 0, lit: 0, wait: 2.6 + i * 0.4 })) }
  /** Wind only matters to a flame, and never starts while it's out. */
  private blow(dt: number, home: boolean) {
    const calm = 0.12 + 0.07 * Math.sin(this.time * 0.6)
    if (this.gustAt > 0) { this.gustAt += dt; const t = this.gustAt; this.wind = lerp(calm, 1, smooth(0, GUST.rise, t) * smooth(GUSTS, GUSTS - GUST.fall, t)); if (t > GUSTS) this.gustAt = 0; return }
    this.wind = ease(this.wind, calm, 2, dt)
    if (this.carrying !== 'flame' || home || this.flame.state === 'out' || this.flame.state === 'catching') return
    this.nextGust -= dt; if (this.nextGust <= 0 && Math.abs(this.x - SWING) > 9) { // the swing moves by itself
      this.gustAt = 1e-6; this.nextGust = lerp(9, 15, this.random()); this.happened.push('gust') }
  }
  private go(phase: Night['phase']) { this.phase = phase; this.since = 0 }
  private end(dt: number) {
    this.speed = this.since > ENDING.open + 0.5 && this.since < ENDING.shut - 0.2 ? 0.72 : 0; this.pace(dt); this.flame.level = Math.max(0, this.flame.level - dt * (this.since > ENDING.open ? 0.5 : 0)); this.shelter = 0; this.wind = ease(this.wind, 0.12, 2, dt)
    if (this.since > ENDING.over) { this.go('over'); this.happened.push('over') }
  }
}

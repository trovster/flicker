import { TAU, clamp, lerp } from './Maths.ts'
import type { Random } from './Maths.ts'
import { STOPS, between } from './World.ts'
import type { Trunk } from './World.ts'

/**
 * Hoods stand behind trunks in the first half. Light sends them away, and out of it they walk.
 * Long ones crawl in the second half. They don't hide: they wait at the edge of the flame, and some start up in the trees.
 */
export interface Thing {
  kind: 'hood' | 'long'; x: number; z: number
  /** How high up a trunk it is. */
  y: number
  /** How much of it is there to see, 0 to 1. */
  out: number
  /** Seconds until it does something. */
  wait: number
  lit: number; sway: number
  /** Which way it is going, for its legs. */
  heading: number; speed: number
}
export interface Light { /** Where you are along the path. */ x: number; kind: 'torch' | 'flame'; on: boolean; aim: number; /** How far a flame keeps them off, on average. */ reach: number }

export const REACH = 0.9
const CONE = Math.cos(0.29), SPAN = 21
const HOOD = { creep: 1.02, dark: 1.75 }, LONG = { creep: 1.7, dark: 2.35, flee: 3.2 }
export const safeAt = (x: number, extra = 0) => STOPS.some((s) => Math.abs(x - s.x) < s.safe + extra)

/** A flame reaches further on the side you hold it out to. */
const LEAN = 0.28
export const reaches = (light: Light, dx: number, dz: number) => light.reach * (1 + LEAN * (dx * Math.cos(light.aim) + dz * Math.sin(light.aim)) / (Math.hypot(dx, dz) || 1))

/** Whether your light falls on a spot. Trunks block a torch. */
export function lights(light: Light, trunks: readonly Trunk[], x: number, z: number) {
  const dx = x - light.x, d = Math.hypot(dx, z)
  if (!light.on) return false
  if (light.kind === 'flame') return d < reaches(light, dx, z)
  if (d > SPAN || (dx * Math.cos(light.aim) + z * Math.sin(light.aim)) / (d || 1) < CONE) return false
  return !between(trunks, Math.min(x, light.x) - 1, Math.max(x, light.x) + 1).some((k) => { const s = ((k.x - light.x) * dx + k.z * z) / (d * d); return s > 0.05 && s < 0.92 && Math.hypot(light.x + dx * s - k.x, z * s - k.z) < k.r * 0.7 })
}

export class Them {
  list: Thing[] = []
  /** Coming after you, however often you light them up. */
  hunting = false
  private trunks: readonly Trunk[]
  private random: Random
  constructor(trunks: readonly Trunk[], random: Random) { this.trunks = trunks; this.random = random }

  /** Starts a stretch with this many of each. */
  gather(hoods: number, longs: number, x: number) {
    const make = (kind: Thing['kind']): Thing => ({ kind, x: x + 30, z: -10, y: 0, out: 0, wait: 0, lit: 0, sway: this.random() * 9, heading: 0, speed: 0 })
    this.hunting = false
    this.list = [...Array.from({ length: hoods }, () => make('hood')), ...Array.from({ length: longs }, () => make('long'))]
    for (const t of this.list) this.hide(t, x)
  }
  /** Finds it a trunk to come out from, some way off. */
  hide(t: Thing, x: number, near = 7.5, far = 15) {
    const { random } = this, back = random() < 0.35, from = between(this.trunks, x - 10, x + far)
    for (let i = 0; i < 120 && from.length; i++) {
      const k = from[Math.floor(random() * from.length)]!, d = Math.hypot(k.x - x, k.z)
      if (d < near || d > far || k.z > 0 || safeAt(k.x, 1) || (i < 90 && back !== k.x < x)) continue
      t.x = k.x + (random() < 0.5 ? -1 : 1) * (k.r + 0.2); t.z = k.z - 0.35; t.y = 0
      if (t.kind === 'long' && k.z > -9 && random() < 0.5) { t.x = k.x; t.z = k.z + k.r + 0.12; t.y = 2.2 + random() * 1.4 }
      t.out = 0; t.lit = 0; t.wait = 0.5 + random() * 1.5; return
    }
    t.x = x + 60; t.out = 0; t.wait = 1 // nowhere to be, so nowhere near
  }

  /** Moves them all, and returns the distance to the nearest that you could see. */
  step(dt: number, light: Light, live: boolean) {
    let nearest = 99; const home = safeAt(light.x)
    for (const t of this.list) {
      const dx = light.x - t.x, d = Math.hypot(dx, t.z) || 0.01, lit = lights(light, this.trunks, t.x, t.z), ux = dx / d, uz = -t.z / d
      const { x } = t; t.wait -= dt; t.speed = 0
      if (t.kind === 'hood') this.hood(t, dt, light, { d, ux, uz, lit, home, live }); else this.long(t, dt, light, { d, ux, uz, home, live })
      if (safeAt(t.x) && !safeAt(x)) t.x = x // they stop at the edge of a checkpoint's light
      if (d > 24 || (live && !this.hunting && d > 8 && t.x < light.x - 7.5 && light.on)) this.hide(t, light.x)
      if (t.out > 0.3) nearest = Math.min(nearest, Math.hypot(light.x - t.x, t.z))
    }
    return nearest
  }
  private hood(t: Thing, dt: number, light: Light, { d, ux, uz, lit, home, live }: { d: number; ux: number; uz: number; lit: boolean; home: boolean; live: boolean }) {
    if (lit) { t.lit += dt; t.out = Math.max(0, t.out - dt * 5); if (t.lit > 0.4 && !this.hunting) { this.hide(t, light.x, light.kind === 'flame' ? light.reach + 3 : 8, 17); t.wait = 1.8 + this.random() * 3 } return }
    if (t.wait > 0) return
    t.out = clamp(t.out + (safeAt(t.x) ? -4 : light.on ? 1.1 : 5) * dt)
    if (!live) return
    if (home) { if (d < 5.5) { t.x -= ux * dt * 1.5; t.z -= uz * dt * 1.5 } return }
    const v = light.on ? HOOD.creep : HOOD.dark; t.x += ux * v * dt; t.z += uz * v * dt; t.speed = v; t.heading = Math.atan2(uz, ux)
  }
  private long(t: Thing, dt: number, light: Light, { d, ux, uz, home, live }: { d: number; ux: number; uz: number; home: boolean; live: boolean }) {
    const reach = reaches(light, t.x - light.x, t.z)
    t.out = clamp(t.out + (t.wait > 0 && t.out === 0 ? 0 : safeAt(t.x) ? -4 : 2.5) * dt)
    if (t.y > 0) { // Up a trunk until you're close or it's dark, then down.
      if (live && (t.lit > 0 || d < reach + 1.6 || (!light.on && !home && d < 10))) { t.lit = 1; t.y = Math.max(0, t.y - dt * lerp(2, 7, clamp(1 - t.y / 4))); if (t.y === 0) { t.lit = 0; t.wait = 0.35; t.z += 0.5 } }
      return
    }
    const edge = home ? 6.2 + Math.sin(t.sway) * 0.6 : light.on ? reach + 0.7 + 0.5 * Math.sin(t.sway) : 0, swing = Math.sin(t.sway + t.x * 0.4) * 0.5
    let v = 0, gx = ux, gz = uz
    if (d < edge - 0.5) { v = -LONG.flee; t.wait = 0.3 }
    else if (live && t.wait <= 0) { if (d > edge + 0.15) { v = light.on || home ? LONG.creep : LONG.dark; const a = Math.atan2(uz, ux) + (light.on ? swing : 0); gx = Math.cos(a); gz = Math.sin(a) } if (light.on && this.random() < dt * 0.9) t.wait = 0.3 + this.random() * 0.9 } // in bursts
    t.x += gx * v * dt; t.z = clamp(t.z + gz * v * dt, -20, 3.2); t.speed = Math.abs(v); if (v) t.heading = turnTo(t.heading, Math.atan2(gz * Math.sign(v), gx * Math.sign(v)), dt * 7)
    for (const o of this.list) if (o !== t && o.kind === 'long') { const ex = t.x - o.x, ez = t.z - o.z, e = Math.hypot(ex, ez) || 1; if (e < 2) { t.x += ex / e * (2 - e) * dt * 2; t.z += ez / e * (2 - e) * dt * 2 } }
  }
  /** A spark makes them flinch. */
  flinch(x: number) { for (const t of this.list) { const d = Math.hypot(x - t.x, t.z) || 1; if (d > 6) continue; t.wait = Math.max(t.wait, 0.42); t.x += (t.x - x) / d * 0.3; t.z += t.z / d * 0.3 } }
  /** All round you, for the last moment before you wake. */
  close(x: number) { this.list.forEach((t, i, { length }) => { const a = Math.PI + (i + 0.5) / length * Math.PI, r = 1.7 + (i % 3) * 0.55; t.x = x + Math.cos(a) * r * 1.15; t.z = -0.5 + Math.sin(a) * r * 0.7; t.y = 0; t.out = 0; t.heading = Math.atan2(-t.z, x - t.x); t.speed = 0 }) }
}
function turnTo(from: number, to: number, by: number) { let d = (to - from) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return from + clamp(d, -by, by) }

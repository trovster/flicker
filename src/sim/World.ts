import { bump, rng, smooth } from './Maths.ts'

// Metres. You walk along x, at z = 0. The forest runs back to z = -45, and you're watched from z = 14.
export type Kind = 'tent' | 'torch' | 'fire' | 'hut'
export interface Stop { x: number; /** Where its light is. */ z: number; kind: Kind; /** How far from it nothing will come. */ safe: number }
/** Somebody dropped the torches. The camp fires come later, once your own torch is finished. */
export const STOPS: readonly Stop[] = [
  { x: 3, z: -2.6, kind: 'tent', safe: 8 },
  { x: 48, z: -1.5, kind: 'torch', safe: 4 },
  { x: 102, z: -1.6, kind: 'torch', safe: 4 },
  { x: 158, z: -1.6, kind: 'torch', safe: 4.4 },
  { x: 196, z: -1.3, kind: 'fire', safe: 4.6 },
  { x: 256, z: -1.3, kind: 'fire', safe: 4.4 },
  { x: 318, z: -1.3, kind: 'fire', safe: 4 },
  { x: 380, z: -4, kind: 'hut', safe: 5 },
]
export const START = 5.4, HUT = STOPS[7]!, DOOR = HUT.x - 1.35
/** The first camp fire, where you leave the torch behind. */
export const FIRST_FIRE = 4
/** Where the battery gives out: near enough to the first camp fire to see its glow. */
export const LAST_OF_THE_BATTERY = 179
export const BECK = 77, FENCE = [112, 148] as const, SWING = 288, SIGN = 352, FAR = 46

/** How far round the beck's bank a spot is: 0 in the middle of it, 1 on dry land. */
export const bank = (x: number, z: number) => smooth(0.7, 2.3, Math.abs(x - BECK - 0.35 * z - 0.5 * Math.sin(z * 0.5)))
export const ground = (x: number, z: number) =>
  0.5 * bump(x * 0.16, z * 0.16) * smooth(1, 6, Math.abs(z)) + 0.1 * bump(x * 0.7, z * 0.7) * smooth(0.4, 2, Math.abs(z)) + 0.25 * Math.sin(x * 0.17) + 0.4 * Math.sin(x * 0.031)
  + 1.6 * smooth(-16, -44, z) - 0.6 * smooth(3, 9, z) - 2.5 * smooth(9, 24, z) - 0.85 * (1 - bank(x, z))
/** The top of the footbridge, which has a step at each end, and of the hut's porch, which has two. */
export const DECK = 0.5 * (ground(BECK - 3.6, 0) + ground(BECK + 3.6, 0)) + 0.36, PORCH = ground(HUT.x, -4) + 0.49
/** What a foot lands on. */
export function tread(x: number, z = 0) {
  const a = Math.abs(x - BECK), land = ground(x, z); if (Math.abs(z) < 0.8 && a < 3.6) return Math.max(land, a < 3.12 ? DECK : (DECK + land) / 2)
  return Math.abs(x - HUT.x + 1.35) < 0.6 && z < -0.5 ? Math.max(land, z < -1.33 ? PORCH : z < -0.88 ? PORCH - 0.23 : PORCH - 0.46) : land
}
/** The same without the steps, for the camera. */
export const path = (x: number) => { const on = smooth(4.2, 2.8, Math.abs(x - BECK)); return ground(x, 0) * (1 - on) + DECK * on }

export interface Trunk { x: number; z: number; r: number; size: number; tall: number; spin: number; /** Which of the shapes it is: pines, then dead ones. */ shape: number }
/** Every tree, in order along the path. */
export function forest(seed: number): Trunk[] {
  const random = rng(seed), trunks: Trunk[] = [], looks = (x: number, kind: number) => x < 104 ? Math.floor(kind * 4) : x < 200 ? 1 + Math.floor(kind * 4) : x < 262 ? 2 + Math.floor(kind * 4) : 4 + Math.floor(kind * 2)
  for (let x = -16; x < HUT.x + 26; x += 3) for (let z = 5.5; z > 4 - FAR; z -= 2.1) {
    const px = x + random() * 2.6, pz = z - random() * 1.8, size = 0.8 + random() ** 2 * 1.3, roll = random(), kind = random(), tall = 0.9 + random() * 0.3, spin = random() * 6.28
    // Thick at first, thinner once everything is dead, and open round the hut.
    const thin = px > 262 && px < 330 ? 0.05 : px > 104 && px < 152 ? -0.05 : 0
    if (roll < (pz > 1 ? 0.9 : pz > -5 ? 0.72 : pz > -14 ? 0.7 : 0.66) + thin) continue
    if (Math.abs(pz) < 1.5 || (pz > 1 && pz < 3.4) || bank(px, pz) < 0.9 || (pz > -3.4 && pz < 0 && px > FENCE[0] - 1 && px < FENCE[1] + 1) || Math.hypot(px - SWING, pz + 2) < 2.4 || Math.hypot(px - SIGN, pz + 1.4) < 1.6) continue
    if (STOPS.some((s) => s.kind === 'hut' ? Math.abs(px - s.x) < 7 && pz > -10 : Math.hypot(px - s.x, pz - s.z) < 3.8 || (pz > 1 && Math.abs(px - s.x) < 5))) continue
    trunks.push({ x: px, z: pz, r: 0.23 * size, size, tall, spin, shape: looks(px, kind) })
  }
  // Black shapes that pass between you and the camera: the nearer they are to it, the bigger and quicker. Never at a checkpoint, where you wake, in front of what you're meant to see, or where the artwork is photographed (32).
  const front = rng(seed + 99); for (let x = 15; x < HUT.x - 9; x += 4.5 + front() * 5.5) {
    const z = 3.6 + front() ** 1.5 * 5, size = 0.75 + front() * 0.45, tall = 0.9 + front() * 0.3, spin = front() * 6.28, shape = looks(x, front())
    if (bank(x, z) < 0.9 || STOPS.some((s) => Math.abs(x - s.x) < 5) || [SWING, SIGN, 32].some((k) => Math.abs(x - k) < 4) || trunks.some((t) => t.z > 1 && Math.abs(t.x - x) < 3)) continue
    trunks.push({ x, z, r: 0.23 * size, size, tall, spin, shape })
  }
  return trunks.sort((a, b) => a.x - b.x)
}
/** The trees between two places along the path. */
export function between(trunks: readonly Trunk[], from: number, to: number) {
  const find = (x: number) => { let a = 0, b = trunks.length; while (a < b) { const m = (a + b) >> 1; if (trunks[m]!.x < x) a = m + 1; else b = m } return a }
  return trunks.slice(find(from), find(to))
}

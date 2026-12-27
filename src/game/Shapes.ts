import * as THREE from 'three'
import { TAU, rng } from '../sim/Maths.ts'
import type { Random } from '../sim/Maths.ts'

type P = readonly [number, number, number]
/** A shape, its colour (three numbers over 1 make it glow), and where it goes. */
export type Part = readonly [THREE.BufferGeometry, string | P, THREE.Matrix4?]

export const at = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, s: number | P = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), typeof s === 'number' ? new THREE.Vector3(s, s, s) : new THREE.Vector3(...s))

/** Sticks several shapes together into one. */
export function merge(parts: readonly Part[]) {
  const all = parts.map(([shape, colour, m]) => { const g = shape.index ? shape.toNonIndexed() : shape.clone(); if (m) g.applyMatrix4(m); return [g, typeof colour === 'string' ? new THREE.Color(colour) : new THREE.Color().setRGB(...colour)] as const }), n = all.reduce((s, [g]) => s + g.attributes.position!.count, 0)
  const p = new Float32Array(n * 3), q = new Float32Array(n * 3), c = new Float32Array(n * 3); let i = 0
  for (const [g, k] of all) { p.set(g.attributes.position!.array, i); q.set(g.attributes.normal!.array, i); for (const end = i + g.attributes.position!.count * 3; i < end; i += 3) c.set([k.r, k.g, k.b], i) }
  return shape(p, q, c)
}
export function shape(p: Float32Array, q?: Float32Array, c?: Float32Array) {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3))
  if (q) g.setAttribute('normal', new THREE.BufferAttribute(q, 3)); else g.computeVertexNormals()
  if (c) g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g
}
/** Triangles, three corners at a time. */
export const facets = (...corners: P[]) => shape(new Float32Array(corners.flat()))

/** A tapering rod from a to b. */
export function rod(a: P, b: P, r0: number, r1: number, sides = 6, open = false) {
  const u = new THREE.Vector3(...a), v = new THREE.Vector3(...b), d = v.clone().sub(u), g = new THREE.CylinderGeometry(r1, r0, d.length(), sides, 1, open)
  return g.applyMatrix4(new THREE.Matrix4().compose(u.clone().add(v).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()), new THREE.Vector3(1, 1, 1)))
}
export const box = (w: number, h: number, d: number, x: number, y: number, z: number, colour: string | P, rx = 0, ry = 0, rz = 0): Part => [new THREE.BoxGeometry(w, h, d), colour, at(x, y, z, rx, ry, rz)]

/** A shape from rings: height, radius, x and z, from the bottom up. */
export function rings(list: readonly (readonly number[])[], sides: number, wobble = 0, r: Random = () => 0.5) {
  const p: number[] = [], ring = list.map(([y = 0, rad = 0, x = 0, z = 0]) => Array.from({ length: sides }, (_, i) => { const a = i / sides * TAU, k = rad * (1 + (r() - 0.5) * wobble); return [x + Math.cos(a) * k, y, z + Math.sin(a) * k] }))
  for (let j = 0; j < ring.length - 1; j++) for (let i = 0; i < sides; i++) { const n = (i + 1) % sides, a = ring[j]![i]!, b = ring[j]![n]!, c = ring[j + 1]![n]!, d = ring[j + 1]![i]!; p.push(...a, ...d, ...c, ...a, ...c, ...b) }
  return shape(new Float32Array(p))
}
/** Soft shading: the same normal wherever corners meet. */
export function round(g: THREE.BufferGeometry) {
  if (g.index) g = g.toNonIndexed()
  const p = g.attributes.position!, n = g.attributes.normal!, sum = new Map<string, number[]>(), key = (i: number) => [p.getX(i), p.getY(i), p.getZ(i)].map((v) => v.toFixed(3)).join()
  for (let i = 0; i < p.count; i++) { const k = key(i), v = sum.get(k) ?? [0, 0, 0]; v[0]! += n.getX(i); v[1]! += n.getY(i); v[2]! += n.getZ(i); sum.set(k, v) }
  for (let i = 0; i < p.count; i++) { const v = sum.get(key(i))!, l = Math.hypot(...v) || 1; n.setXYZ(i, v[0]! / l, v[1]! / l, v[2]! / l) }
  return g
}
export const ball = (r: number, x: number, y: number, z: number, colour: string | P, s: P = [1, 1, 1], detail = 2): Part => [round(new THREE.IcosahedronGeometry(r, detail)), colour, at(x, y, z, 0, 0, 0, s)]

/** Tall pines, most of whose branches have dropped. The simple ones are for the back, where nobody can tell. */
export function pine(seed: number, bare: boolean, simple: boolean) {
  const r = rng(seed), lean = [(r() - 0.5) * 0.05, (r() - 0.5) * 0.05] as const, H = 19, bend = (y: number) => [lean[0] * y + 0.12 * Math.sin(y * 0.6 + seed), lean[1] * y] as const, list: number[][] = [], steps = simple ? 6 : 12
  for (let i = 0; i <= steps; i++) { const y = (i / steps) ** 1.7 * H; list.push([y - 0.3, 0.25 * (1 - y / H * 0.65) + 0.22 * Math.exp(-y * 2.3), ...bend(y)]) }
  const parts: Part[] = [[round(rings(list, simple ? 6 : 9, 0.12, r)), '#5d5a57']]
  for (let i = 0; i < (bare ? 16 : 30); i++) {
    const y = (bare ? 1.7 : 3.4) + r() * (bare ? 13 : 14), a = r() * TAU, l = (bare ? 0.35 : 0.9) + r() * (bare ? 1.1 : 1.5), [x, z] = bend(y), dx = Math.cos(a), dz = Math.sin(a), drop = bare ? (r() - 0.35) * 0.5 : -0.25 - r() * 0.35
    const m: P = [x + dx * l * 0.55, y + drop * l * 0.3, z + dz * l * 0.55], e: P = [x + dx * l, y + drop * l, z + dz * l]
    if (simple) parts.push([rod([x, y, z], e, bare ? 0.045 : 0.09, 0.01, 3, true), bare ? '#4a4745' : '#353f3c']); else parts.push([rod([x, y, z], m, 0.05, 0.03, 4, true), '#4a4745'], [rod(m, e, 0.03, 0.006, 4, true), '#4a4745'])
    if (!bare) for (let k = 0; k < (simple ? 3 : 7); k++) { const t = 0.25 + k * (simple ? 0.28 : 0.12), q: P = [x + dx * l * t, y + drop * l * t * (t > 0.55 ? 1 : 0.55), z + dz * l * t], s = (r() - 0.5) * 0.5; parts.push([rod(q, [q[0] + dx * 0.12 - dz * s, q[1] - 0.18 - r() * 0.34, q[2] + dz * 0.12 + dx * s], simple ? 0.03 : 0.016, 0.003, 3, true), '#2c3836']) }
  }
  return merge(parts)
}
/** Dead ones, all elbows and fingers. */
export function dead(seed: number, simple: boolean) {
  const r = rng(seed), H = 9.5 + r() * 2, turn = r() * TAU, bend = (y: number) => { const k = 0.035 * Math.max(0, y - 1.5) ** 1.5; return [Math.cos(turn) * k + 0.16 * Math.sin(y * 1.1 + seed), Math.sin(turn) * k * 0.4 + 0.1 * Math.sin(y * 0.8)] as const }, list: number[][] = [], steps = simple ? 7 : 14
  for (let i = 0; i <= steps; i++) { const y = (i / steps) ** 1.5 * H; list.push([y - 0.3, 0.27 * (1 - y / H * 0.86) + 0.3 * Math.exp(-y * 2.1), ...bend(y)]) }
  const parts: Part[] = [[round(rings(list, simple ? 6 : 9, 0.22, r)), '#5b5550']]
  const limb = (from: THREE.Vector3, way: THREE.Vector3, length: number, thick: number, depth: number) => {
    const n = simple ? 2 : 4; let a = from, d = way.clone().normalize()
    for (let i = 0; i < n; i++) {
      const b = a.clone().addScaledVector(d, length / n); parts.push([rod(a.toArray(), b.toArray(), thick * (1 - i / n * 0.8), thick * (1 - (i + 1) / n * 0.8), simple ? 3 : 5, true), depth ? '#48433f' : '#524c47'])
      if (depth < (simple ? 1 : 2) && i) for (const s of [-1, 1]) if (r() < 0.75) limb(b, new THREE.Vector3(d.x + s * d.z * 0.9 + (r() - 0.5) * 0.7, d.y + (r() - 0.35) * 0.9, d.z - s * d.x * 0.9 + (r() - 0.5) * 0.7), length * (0.3 + r() * 0.25), thick * 0.45, depth + 1)
      a = b; d = d.clone().add(new THREE.Vector3((r() - 0.5) * 0.9, (r() - 0.45) * 0.9, (r() - 0.5) * 0.9)).normalize()
    }
  }
  for (let i = 0; i < 9; i++) { const y = 2.3 + (i + r()) / 9 * (H - 2.8), a = r() * TAU, [x, z] = bend(y); limb(new THREE.Vector3(x, y - 0.3, z), new THREE.Vector3(Math.cos(a), 0.15 + r() * 0.7, Math.sin(a)), 1.1 + r() * 2.1, 0.09 * (1.2 - y / H * 0.6), 0) }
  const [x, z] = bend(H); for (const s of [-1, 1]) limb(new THREE.Vector3(x, H - 0.4, z), new THREE.Vector3(s * 0.7, 1, (r() - 0.5) * 0.8), 1.8, 0.06, 0)
  return merge(parts)
}

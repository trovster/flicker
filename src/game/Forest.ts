import * as THREE from 'three'
import { TAU, bump, clamp, rng, smooth } from '../sim/Maths.ts'
import { BECK, DECK, FENCE, HUT, SIGN, STOPS, SWING, bank, ground } from '../sim/World.ts'
import type { Trunk } from '../sim/World.ts'
import { at, ball, box, dead, facets, merge, pine, rings, rod, round } from './Shapes.ts'
import type { Part } from './Shapes.ts'
import { burning, matt, specks, u } from './Shade.ts'

/** How much of the forest is drawn, or not drawn, at once. */
const CHUNK = 32
const WOOD = '#4a4038', DARK = '#2d2623', CANVAS = '#8f8a76', RED = '#a3382b'
const clear = (x: number, z: number) => STOPS.some((s) => s.kind === 'hut' ? Math.abs(x - s.x) < 3.6 && z > -7.5 && z < -0.4 : Math.hypot(x - s.x, z - s.z) < 2)

/** A torch, lying along x with its lens at 0.56. The lens is lit. */
const torch = (lit: boolean): Part[] => [[rod([0.33, 0, 0], [0.52, 0, 0], 0.028, 0.03, 8), '#2b2f33'], [rod([0.5, 0, 0], [0.56, 0, 0], 0.03, 0.05, 8), '#3a3f44'], [new THREE.CircleGeometry(0.043, 10).rotateY(Math.PI / 2).translate(0.562, 0, 0), lit ? [4.4, 4.8, 5] : '#111']]

export class Forest {
  readonly scene = new THREE.Scene()
  /** The window, and the room behind the door, which go out at the end. */
  private lit: THREE.Mesh
  private lamp = new THREE.MeshBasicMaterial({ vertexColors: true })
  private room: THREE.Mesh
  private door: THREE.Group
  private swing: THREE.Group
  /** Whatever was in there already. */
  private watchers = new THREE.Group()
  private stare = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffe9c8').multiplyScalar(1.7), transparent: true, depthWrite: false })
  private effigies: THREE.Group[] = []
  private flames: { x: number; mesh: THREE.Mesh }[] = []
  /** Which way each fallen torch points. */
  readonly lying = new Map<number, THREE.Vector3>()

  constructor(trunks: readonly Trunk[]) {
    const { scene } = this, r = rng(31), paint = matt(), put = (parts: readonly Part[], x: number, y: number, z: number, turn = 0, tilt = 0, m: THREE.Material = paint) => { const o = new THREE.Mesh(merge(parts), m); o.position.set(x, y, z); o.rotation.set(0, turn, tilt); scene.add(o); return o }
    this.land(paint, trunks, r)
    const on = (x: number, z: number) => ground(x, z)

    // Fallen trunks, with a pale broken end.
    const log = merge([[round(rings([[-2.6, 0.24], [-1, 0.22], [1, 0.19], [2.7, 0.14]], 8, 0.15, r)), '#514e4b'], [rings([[-2.61, 0.001], [-2.6, 0.24]], 8), '#8a8276']])
    for (const [x, z, a] of [[11, -3.6, 0.3], [18.5, -6, -0.5], [37, -3.1, -0.2], [62, -4.2, 0.5], [88, -3.4, -0.3], [170, -3.8, 0.2], [214, -3.2, -0.4], [236, -5, 0.3], [271, -3.4, 0.1], [300, -4.4, -0.5], [338, -3.3, 0.3], [361, -4.6, -0.2]] as const) { const o = new THREE.Mesh(log, paint); o.position.set(x, on(x, z) + 0.18, z); o.rotation.set(0, a, Math.PI / 2 - 0.05); scene.add(o) }

    this.tent(put, 3, -2.6, true)
    this.beck(put)
    this.fence(put)
    { // 1. Somebody's rucksack, spilled, and their torch on a stone.
      const x = 48, z = -1.5, y = on(x, z); put([[round(rings([[0, 0.2], [0.18, 0.24], [0.42, 0.19], [0.5, 0.06]], 9, 0.1, r)), '#4b4a3c', at(-0.75, 0.16, -0.25, 0.3, 0, 1.25)], [rod([-0.95, 0.34, -0.5], [-0.95, 0.34, 0.05], 0.07, 0.07, 8), '#6b6652'], box(0.16, 0.02, 0.22, -0.2, 0.03, 0.32, '#cfc8b4', 0, 0.5), box(0.12, 0.02, 0.17, 0.12, 0.02, 0.5, '#cfc8b4', 0, -0.4), [rod([-0.45, 0.04, 0.42], [-0.28, 0.04, 0.5], 0.045, 0.045, 8), '#7d8a8c'], [new THREE.DodecahedronGeometry(0.17, 0), '#55585a', at(0.05, 0.02, 0, 0.4, 0.3, 0, [1.3, 0.8, 1])]], x, y, z); this.fall(put, 1, x, y + 0.17, z, 0.55, 0.16)
    }
    { // 2. A small red coat, folded on a stump. It's the same as yours.
      const x = 102, z = -1.6, y = on(x, z); put([[round(rings([[-0.1, 0.42], [0.12, 0.31], [0.48, 0.27]], 10, 0.14, r)), '#4d4743'], [rings([[0.48, 0.27], [0.481, 0.001]], 10), '#8a8276'], [round(rings([[0, 0.24], [0.07, 0.23], [0.12, 0.12], [0.13, 0.001]], 10, 0.2, r)), RED, at(0, 0.48, 0, 0, 0, 0, [1, 1, 0.8])], [rod([0.16, 0.54, 0.12], [0.3, 0.2, 0.26], 0.05, 0.04, 7), RED], box(0.16, 0.09, 0.1, -0.5, 0.05, 0.3, '#17191b', 0, 0.4), box(0.16, 0.09, 0.1, -0.52, 0.05, 0.5, '#17191b', 0, 0.1)], x, y, z); this.fall(put, 2, x + 0.5, y + 0.06, z + 0.35, 0.95, 0.2)
    }
    { // 3. Six torches in a ring, all pointing out.
      const x = 158, z = -1.6, y = on(x, z), beam = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, vertexShader: 'varying float vT, vEdge; void main() { vT = (position.x - 0.58) / 2.6; vec4 p = modelViewMatrix * vec4(position, 1.0); vEdge = abs(dot(normalize(normalMatrix * normal), normalize(p.xyz))); gl_Position = projectionMatrix * p; }', fragmentShader: 'varying float vT, vEdge; void main() { gl_FragColor = vec4(vec3(0.86, 0.96, 1.0) * 0.16 * pow(1.0 - vT, 2.0) * vEdge * vEdge, 1.0); }' })
      for (let i = 0; i < 6; i++) { const a = 0.42 + i / 6 * TAU; if (!i) continue; const o = put(torch(true), x + Math.cos(a) * 0.45, y + 0.07 + 0.03 * i, z - Math.sin(a) * 0.45, a, 0.1); const c = new THREE.Mesh(new THREE.ConeGeometry(0.62, 2.6, 18, 1, true).rotateZ(Math.PI / 2).translate(1.88, 0, 0), beam); o.add(c) }
      put([[rings([[0, 0.3], [0.03, 0.28], [0.04, 0.001]], 12, 0.2, r), '#1d1f20']], x, y + 0.01, z); this.fall(put, 3, x + 0.42, y + 0.09, z - 0.18, 0.42, 0.2)
    }
    // The camp fires.
    const beds = (x: number, z: number) => { const parts: Part[] = []; for (let i = 0; i < 5; i++) { const a = i / 5 * TAU; parts.push([rod([Math.cos(a) * 0.55, 0.05, Math.sin(a) * 0.55], [-Math.cos(a) * 0.12, 0.5, -Math.sin(a) * 0.12], 0.07, 0.055), '#2b2320']) } for (let i = 0; i < 10; i++) { const a = i / 10 * TAU; parts.push([new THREE.DodecahedronGeometry(0.15 + r() * 0.05, 0), '#55585a', at(Math.cos(a) * 0.8, 0.04, Math.sin(a) * 0.8, r(), r(), 0)]) } put(parts, x, on(x, z), z) }
    const fire = burning([[-0.02, 1.25, 0], [-0.3, 0.8, -0.25], [0.28, 0.88, 0.22], [0.12, 0.62, 0.5], [-0.16, 0.6, -0.4]], u.uBlaze)
    for (const { x, z, kind } of STOPS) if (kind === 'fire') { beds(x, z); const m = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2).translate(0, 0.85, 0), fire); m.position.set(x, on(x, z) + 0.12, z + 0.1); m.renderOrder = 2; scene.add(m); this.flames.push({ x, mesh: m }) }
    put([[rod([-2.7, 0.2, -0.9], [-1.5, 0.22, -1.5], 0.2, 0.18, 8), '#514a44'], ...Array.from({ length: 7 }, (_, i): Part => [rod([1.5 + r() * 0.2, 0.06 + i * 0.045, -0.9 + r() * 0.3], [2.4 + r() * 0.2, 0.06 + i * 0.045, -1.2 + r() * 0.3], 0.03, 0.02, 5), '#5d5249'])], 196, on(196, -1.3), -1.3)
    this.tent(put, 252.4, -3.6, false); put([[rod([1.4, 0.2, -1.2], [2.6, 0.22, -0.8], 0.2, 0.18, 8), '#514a44']], 256, on(256, -1.3), -1.3)
    { // The last fire has a chair beside it, facing the trees.
      const y = on(320, -2.1); put([box(0.5, 0.05, 0.46, 0, 0.45, 0, WOOD), box(0.5, 0.6, 0.05, 0, 0.75, 0.22, WOOD, -0.1), ...[[-0.21, -0.19], [0.21, -0.19], [-0.21, 0.19], [0.21, 0.19]].map(([x = 0, z = 0]) => box(0.05, 0.45, 0.05, x, 0.22, z, WOOD))], 320, y, -2.1, 0.35)
    }
    this.swing = this.hangSwing(put)
    { // Figures made of sticks, hanging where you have to walk past them.
      const doll = merge([[rod([0, 0, 0], [0, -0.55, 0], 0.018, 0.014, 5), '#6a5c4c'], [rod([-0.24, -0.16, 0], [0.24, -0.22, 0], 0.014, 0.01, 5), '#6a5c4c'], [rod([0, -0.54, 0], [-0.15, -0.9, 0.02], 0.014, 0.008, 5), '#6a5c4c'], [rod([0, -0.54, 0], [0.16, -0.88, 0], 0.014, 0.008, 5), '#6a5c4c'], [new THREE.TorusGeometry(0.075, 0.012, 5, 12), '#6a5c4c', at(0, 0.08, 0)], [rod([0, 0.15, 0], [0, 4, 0], 0.004, 0.004, 3, true), '#8a7f70']])
      for (const [x, z, y] of [[327.5, -2.2, 2.1], [333, -3.1, 2.5], [335, -1.9, 1.95], [341, -2.6, 2.3], [346, -2, 2.05]] as const) { const g = new THREE.Group(), o = new THREE.Mesh(doll, paint); o.position.y = -4; g.position.set(x, on(x, z) + y + 4, z); g.add(o); scene.add(g); this.effigies.push(g) }
    }
    { const y = on(SIGN, -1.4); put([box(0.1, 1.7, 0.1, 0, 0.8, 0, WOOD, 0, 0, 0.05), [facets([-0.35, 1.25, 0.07], [0.4, 1.3, 0.07], [0.4, 1.55, 0.07], [-0.35, 1.25, 0.07], [0.4, 1.55, 0.07], [-0.35, 1.5, 0.07], [0.4, 1.24, 0.07], [0.66, 1.43, 0.07], [0.4, 1.61, 0.07]), '#8a7d6c'], box(0.62, 0.2, 0.03, -0.12, 1, 0.07, '#6f6456', 0, 0, -0.22)], SIGN, y, -1.4) }
    ;[this.lit, this.room, this.door] = this.hut(put)
  }

  /** The ground and everything that grows or lies on it, in pieces. */
  private land(paint: THREE.Material, trunks: readonly Trunk[], r: () => number) {
    const earth = matt({ surface: 'float leaf = noise(vP.xz * 7.0) * 0.6 + noise(vP.xz * 19.0) * 0.4; c *= 0.62 + 0.75 * leaf; n = normalize(n + 0.35 * vec3(noise(vP.xz * 11.0) - 0.5, 0.0, noise(vP.xz * 11.0 + 9.0) - 0.5));' }), trees = matt({ sway: 0.0007 }), leaves = matt({ sway: 0.28 })
    const near = [pine(9, false, false), pine(14, false, false), pine(3, true, false), pine(5, true, false), dead(2, false), dead(11, false)], far = [pine(9, false, true), pine(14, false, true), pine(3, true, true), pine(5, true, true), dead(2, true), dead(11, true)]
    const blades = (n: number, colour: string, tall: number, curl: number) => merge(Array.from({ length: n }, (_, i): Part => { const a = i / n * TAU + r(), l = tall * (0.75 + r() * 0.6); return [rings([[0, 0.035], [l * 0.7, 0.03, l * 0.25 * curl], [l, 0.003, l * 0.75 * curl]], 3), colour, at(0, 0, 0, 0, a, 0)] }))
    const fern = blades(9, '#39453f', 0.42, 1), reed = blades(8, '#57523f', 0.62, 0.4), stone = merge([[new THREE.DodecahedronGeometry(1, 0), '#5a5e60']])
    // Closer together near the path, where they're looked at.
    const rows: number[] = []; for (let z = 25; z > -50; z -= z > 6 ? 2.4 : z > -7 ? 0.32 : z > -18 ? 0.8 : 2) rows.push(z)
    const green = new THREE.Color('#4b4f4d'), ash = new THREE.Color('#57524c'), trodden = new THREE.Color('#77736b'), k = new THREE.Color()
    for (let x0 = -32; x0 < HUT.x + 40; x0 += CHUNK) {
      const across = 88, p = new Float32Array(rows.length * (across + 1) * 3), n = p.slice(), c = p.slice(), index: number[] = []
      rows.forEach((z, j) => { for (let i = 0; i <= across; i++) {
        const x = x0 + i / across * CHUNK, a = (j * (across + 1) + i) * 3, y = ground(x, z), e = 0.05; p.set([x, y, z], a)
        const nx = y - ground(x + e, z), nz = y - ground(x, z + e), l = Math.hypot(nx, e, nz); n.set([nx / l, e / l, nz / l], a)
        k.copy(green).lerp(ash, smooth(150, 230, x)).lerp(trodden, smooth(1.5, 0.3, Math.abs(z + 0.2 * Math.sin(x)))).multiplyScalar((0.8 + 0.35 * bump(x * 1.6, z * 1.6)) * (0.55 + 0.45 * bank(x, z))); c.set([k.r, k.g, k.b], a)
        if (i < across && j < rows.length - 1) { const b = j * (across + 1) + i, d = b + across + 1; index.push(b, b + 1, d, b + 1, d + 1, d) }
      } })
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(n, 3)); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.setIndex(index); this.scene.add(new THREE.Mesh(g, earth))

      const several = (shape: THREE.BufferGeometry, m: THREE.Material, list: THREE.Matrix4[]) => { if (!list.length) return; const o = new THREE.InstancedMesh(shape, m, list.length); list.forEach((q, i) => o.setMatrixAt(i, q)); o.computeBoundingSphere(); this.scene.add(o) }
      const stands = [...near, ...far].map((): THREE.Matrix4[] => []); for (const t of trunks) if (t.x >= x0 && t.x < x0 + CHUNK) stands[t.shape + (t.z < -15 ? 6 : 0)]!.push(at(t.x, ground(t.x, t.z), t.z, 0, t.spin, 0, [t.size, t.tall, t.size]))
      ;[...near, ...far].forEach((q, i) => several(q, trees, stands[i]!))
      const ferns: THREE.Matrix4[] = [], reeds: THREE.Matrix4[] = [], stones: THREE.Matrix4[] = [], life = 1 - 0.75 * smooth(180, 270, x0 + CHUNK / 2)
      for (let i = 0; i < 190; i++) { const x = x0 + r() * CHUNK, z = 4.5 - r() ** 0.7 * 26, wet = bank(x, z); if (Math.abs(z) < 0.9 || (z > 0 && r() < 0.6) || clear(x, z) || wet < 0.45 || Math.hypot(x - 252.4, z + 3.6) < 1.9) continue; const q = at(x, ground(x, z) - 0.03, z, 0, r() * 6, 0, 0.6 + r()); if (wet < 0.98 || r() > life + 0.35) reeds.push(q); else if (r() < life) ferns.push(q) }
      for (let i = 0; i < 26; i++) { const x = x0 + r() * CHUNK, z = 3 - r() * 16; if (Math.abs(z) < 1 || clear(x, z)) continue; stones.push(at(x, ground(x, z), z, r(), r() * 6, 0, [0.15 + r() * 0.35, 0.1 + r() * 0.25, 0.15 + r() * 0.35])) }
      several(fern, leaves, ferns); several(reed, leaves, reeds); several(stone, paint, stones)
    }
  }
  private fall(put: Put, stop: number, x: number, y: number, z: number, turn: number, tilt: number) {
    const o = put(torch(true), x, y, z, turn, tilt), way = new THREE.Vector3(1, 0, 0).applyEuler(o.rotation); this.lying.set(stop, way); this.torchAt.set(stop, o.position.clone().addScaledVector(way, 0.58))
  }
  /** Where the light of each fallen torch starts. */
  readonly torchAt = new Map<number, THREE.Vector3>()

  /** Yours has a lantern inside and the zip undone. The other has been empty for a long time. */
  private tent(put: Put, x: number, z: number, mine: boolean) {
    const a = [-1.5, 0, 1.3] as const, b = [1.5, 0, 1.3] as const, d = [-1.5, 0, -1.4] as const, e = [1.5, 0, -1.4] as const, y = ground(x, z)
    if (mine) {
      const c = [0.1, 1.55, 1.15] as const, f = [0.1, 1.45, -1.3] as const, q = [0.62, 0, 1.55] as const, w = [-0.35, 0, 1.4] as const
      put([[facets(d, a, c, d, c, f, b, e, f, b, f, c, a, w, c, q, b, c), CANVAS], [rod([0.1, 1.4, 1.2], [0.1, 1.75, 1.25], 0.02, 0.02), '#333333'], [rod([0.1, 1.6, 1.2], [0.4, 0, 2.6], 0.008, 0.008, 3), '#777777'], [rod([-1.5, 0.1, 1.3], [-2.2, 0, 1.9], 0.008, 0.008, 3), '#777777'], [facets(w, [0.62, 0, 1.2], [0.1, 1.5, 1.1]), [1.55, 1.33, 1.12]]], x, y, z, 0.25)
    } else {
      const c = [0.45, 0.95, 1.05] as const, f = [0.1, 1.35, -1.3] as const
      put([[facets(d, a, c, d, c, f, b, e, f, [0.9, 0.5, 0.4], f, c, a, [-0.5, 0, 1.5], c, [0.9, 0.2, 1.5], b, c, b, f, [0.9, 0.5, 0.4]), '#5f5b4f'], [rod([0.1, 0, -1.3], [0.1, 1.6, -1.35], 0.02, 0.02), '#333333'], [rod([0.45, 0, 1.1], [0.62, 1.1, 1.05], 0.02, 0.02), '#333333'], [facets([-0.5, 0.02, 1.5], [0.9, 0.02, 1.5], [0.2, 0.02, 2.5]), '#4a473e']], x, y, z, 0.2)
    }
  }
  private beck(put: Put) {
    const water = matt({ surface: 'float w = noise(vP.xz * vec2(2.2, 7.0) + vec2(uTime * 0.25, uTime * 1.1)); n = normalize(vec3((w - 0.5) * 0.9, 1.0, (noise(vP.xz * vec2(3.0, 5.0) - vec2(0.0, uTime * 0.9)) - 0.5) * 0.9)); shine += (held(vP) * seen(vP.xz, uHeld.xz, 0) + stopped(vP)) * smoothstep(0.62, 0.86, w) * 0.5 + vec3(0.05, 0.07, 0.08) * uNight * smoothstep(0.6, 0.9, w);' })
    const p: number[] = [], level = (z: number) => ground(BECK + 0.35 * z + 0.5 * Math.sin(z * 0.5), z) + 0.34; for (let z = 12; z > -46; z -= 1) for (const [q, w] of [[z, -1], [z, 1], [z - 1, 1], [z, -1], [z - 1, 1], [z - 1, -1]] as const) p.push(BECK + 0.35 * q + 0.5 * Math.sin(q * 0.5) + w * 1.9, level(q), q)
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(p), 3)); g.computeVertexNormals(); this.scene.add(new THREE.Mesh(merge([[g, '#1c2326']]), water))
    const y = DECK, planks: Part[] = [[rod([-3.1, -0.14, -0.55], [3.1, -0.14, -0.55], 0.09, 0.09, 6), DARK], [rod([-3.1, -0.14, 0.55], [3.1, -0.14, 0.55], 0.09, 0.09, 6), DARK]], r = rng(5)
    for (let i = 0; i < 19; i++) if (i !== 11) planks.push(box(0.27, 0.05, 1.35 + r() * 0.12, -2.97 + i * 0.33, -0.03, 0, ['#5c5148', '#544a42', '#665a50'][i % 3]!, 0, (r() - 0.5) * 0.08, (r() - 0.5) * 0.04))
    for (const s of [-1, 1]) { const low = (ground(BECK + s * 3.36, 0) - DECK) / 2; planks.push(box(0.46, 0.05, 1.3, s * 3.36, low - 0.025, 0, '#665a50'), box(0.06, 0.3, 1.1, s * 3.5, low - 0.2, 0, DARK), box(0.06, 0.4, 1.2, s * 3.1, low - 0.05, 0, DARK)) } // a step at each end
    for (const x of [-2.9, -0.9, 1.1, 2.9]) planks.push(box(0.08, 1, 0.08, x, 0.4, -0.7, WOOD, 0, 0, (r() - 0.5) * 0.12)); planks.push([rod([-3, 0.85, -0.7], [1.1, 0.8, -0.7], 0.035, 0.03, 5), WOOD], [rod([1.1, 0.8, -0.7], [2.7, 0.15, -0.6], 0.03, 0.03, 5), WOOD]); put(planks, BECK, y, 0)
  }
  /** Somebody has hung things along it. */
  private fence(put: Put) {
    const parts: Part[] = [], r = rng(8), z = -2.3, [from, to] = FENCE, x0 = (from + to) / 2, top = (x: number, h: number): [number, number, number] => [x - x0, ground(x, z) + h, z]
    for (let x = from; x <= to; x += 2.4) {
      const lean = (r() - 0.5) * 0.24; parts.push([rod(top(x, -0.2), [x - x0 + lean, ground(x, z) + 1.15 + r() * 0.15, z], 0.055, 0.045, 6), WOOD])
      if (x + 2.4 <= to) for (const h of [0.45, 0.9]) if (r() < 0.86) { const down = r() < 0.16; parts.push([rod(top(x, h), top(x + 2.4, down ? 0.05 : h + (r() - 0.5) * 0.1), 0.03, 0.028, 5), '#574c43']) }
    }
    for (const [x, colour] of [[118.2, '#6d7f8a'], [124.4, RED], [131, '#8f8a76'], [137.7, RED], [142.6, '#4e5a48']] as const) parts.push([round(rings([[0, 0.13], [0.22, 0.12], [0.36, 0.07], [0.42, 0.03]], 8, 0.25, r)), colour, at(x - x0, ground(x, z) + 0.52, z + 0.07, 0, 0, (r() - 0.5) * 0.3, [1, 1, 0.45])], [rod(top(x - 0.1, 0.84), [x - x0 - 0.2, ground(x, z) + 0.5, z + 0.09], 0.035, 0.028, 6), colour], [rod(top(x + 0.1, 0.84), [x - x0 + 0.2, ground(x, z) + 0.52, z + 0.09], 0.035, 0.028, 6), colour])
    put(parts, x0, 0, 0)
  }
  private hangSwing(put: Put) {
    const y = ground(SWING, -2); put([[round(rings([[-0.3, 0.42], [0.6, 0.27], [2.6, 0.23, -0.1], [4.3, 0.17, 0.1], [5.6, 0.08, 0.5], [6.4, 0.01, 0.8]], 8, 0.15)), '#5b5550'], [rod([0, 3.35, 0], [1.4, 3.75, 0.05], 0.12, 0.09, 6), '#5b5550'], [rod([1.4, 3.75, 0.05], [2.9, 3.7, 0], 0.09, 0.03, 6), '#5b5550'], [rod([0, 4.2, 0], [-1.2, 5, 0.1], 0.08, 0.02, 5), '#524c47'], [rod([0.1, 4.6, 0], [-0.4, 6, -0.3], 0.06, 0.01, 5), '#524c47']], SWING - 1.6, y, -2.2)
    const g = new THREE.Group(), o = new THREE.Mesh(merge([[rod([-0.24, 0, 0], [-0.24, -3.05, 0], 0.012, 0.012, 4, true), '#8a8276'], [rod([0.24, 0, 0], [0.24, -3.05, 0], 0.012, 0.012, 4, true), '#8a8276'], box(0.56, 0.05, 0.2, 0, -3.07, 0, '#6f6456')]), matt()); g.position.set(SWING + 0.4, y + 3.72, -2.2); g.add(o); this.scene.add(g); return g
  }
  private hut(put: Put): [THREE.Mesh, THREE.Mesh, THREE.Group] {
    const y = ground(HUT.x, -4) + 0.45, r = rng(6), parts: Part[] = []
    for (let i = 0; i < 11; i++) { const c = ['#4f4640', '#5a5049', '#463e39'][i % 3]!, h = 0.13 + i * 0.235; if (h > 2.05) parts.push(box(4.7, 0.235, 3.4, 0, h, 0, c)); else parts.push(box(0.45, 0.235, 3.4, -2.125, h, 0, c), box(3.15, 0.235, 3.4, 0.775, h, 0, c), box(4.7, 0.235, 0.2, 0, h, -1.6, c)) }
    for (const a of [-2, 0, 2]) parts.push(box(0.25, 1.2, 0.25, a, -0.55, 1.4, '#333333'))
    parts.push(box(6, 0.12, 1.3, 0, -0.02, 2.2, '#5c5148'), box(1.1, 0.12, 0.5, -1.35, -0.25, 3.05, '#5c5148'), box(1.1, 0.12, 0.5, -1.35, -0.48, 3.4, '#5c5148')); for (const a of [-2.8, 2.8]) parts.push(box(0.12, 2.6, 0.12, a, 1.2, 2.7, '#3d3631'))
    const A = [-3.2, 2.45, 3] as const, B = [3.2, 2.45, 3] as const, C = [-2.9, 4.5, -0.3] as const, D = [2.9, 4.5, -0.3] as const, E = [-3.2, 2.4, -2.2] as const, F = [3.2, 2.4, -2.2] as const
    parts.push([facets(A, B, D, A, D, C, B, F, D, E, A, C, E, D, F, E, C, D), '#3a3836'], box(0.6, 1.5, 0.6, 1.5, 4.5, -0.6, '#4d4b4a'), box(0.06, 1, 0.1, 0.95, 1.45, 1.76, DARK), box(1.2, 0.06, 0.1, 0.95, 1.45, 1.76, DARK), ...[-1.93, -0.78].map((x) => box(0.09, 2.1, 0.12, x, 1.03, 1.7, DARK)))
    for (let i = 0; i < 5; i++) parts.push([rod([2.55, 0.1 + i * 0.13, 1.9 + r() * 0.1], [2.55, 0.1 + i * 0.13, 2.5], 0.07, 0.07, 6), '#665a4e'])
    put(parts, HUT.x, y, -4.2)
    // What shows through the window, and through the door while it's open: a warm room, until it isn't.
    const lit = put([box(1.15, 0.95, 0.02, 0.95, 1.45, 1.715, [2.2, 1.2, 0.46])], HUT.x, y, -4.2, 0, 0, this.lamp), room = put([box(1.1, 1.88, 0.02, -1.35, 1.02, 1.3, [1.12, 0.82, 0.44])], HUT.x, y, -4.2, 0, 0, this.lamp)
    const door = new THREE.Group(); door.position.set(HUT.x - 1.88, y + 0.05, -4.2 + 1.72); door.add(new THREE.Mesh(merge([box(1.03, 1.94, 0.07, 0.52, 0.98, 0, DARK), box(0.95, 0.09, 0.03, 0.52, 0.5, 0.05, '#3a312c'), box(0.95, 0.09, 0.03, 0.52, 1.5, 0.05, '#3a312c'), ball(0.035, 0.9, 1, 0.07, '#8a8276', [1, 1, 1], 1)]), matt())); this.scene.add(door)
    for (const [x, h, s] of [[0.62, 1.62, 1], [1.24, 1.72, 0.8], [0.95, 1.22, 0.9], [1.33, 1.2, 0.6], [0.55, 1.14, 0.55]] as const) for (const k of [-1, 1]) { const e = new THREE.Mesh(new THREE.CircleGeometry(1, 14).scale(0.062 * s, 0.034 * s, 1).rotateZ(k * 0.3), this.stare); e.position.set(HUT.x + x + k * 0.1 * s, y + h, -4.2 + 1.79); this.watchers.add(e) }
    this.scene.add(this.watchers)
    return [lit, room, door]
  }

  /** `open` is how far the door is, 0 to 1, and `lamp` is the light inside. */
  update(t: number, wind: number, eye: number, open: number, lamp: number, watched: number) {
    this.watchers.visible = watched > 0.01; this.stare.opacity = watched; for (const [i, e] of this.watchers.children.entries()) e.scale.y = Math.sin(t * 0.9 + (i >> 1) * 2.3) > 0.99 ? 0.1 : 1
    this.swing.rotation.z = 0.3 * Math.sin(t * 1.75) * (0.75 + 0.25 * Math.sin(t * 0.13)); this.door.rotation.y = open * 1.9; this.lit.visible = lamp > 0.02; this.room.visible = this.lit.visible && open > 0; this.lamp.color.setScalar(lamp)
    this.effigies.forEach((g, i) => { g.rotation.z = (0.05 + wind * 0.12) * Math.sin(t * (1.1 + i * 0.13) + i * 2) - wind * 0.1; g.rotation.y = 0.8 * Math.sin(t * 0.4 + i) })
    for (const { x, mesh } of this.flames) mesh.visible = Math.abs(x - eye) < 24
  }
}
type Put = (parts: readonly Part[], x: number, y: number, z: number, turn?: number, tilt?: number, m?: THREE.Material) => THREE.Mesh

/** Everything that drifts: fireflies, dust in the light, leaves in a gust, embers, and the lighter's sparks. */
export function drift() {
  const blown = { value: 0 }, hand = { value: new THREE.Vector3() }, glint = { value: 0 }
  const flies = specks(54, `vec3 k = seed.xyz * 2.0 - 1.0; p = uStop + vec3(k.x * 2.6, 0.55 + seed.y * 1.5, k.z * 1.5) + 0.45 * vec3(sin(uTime * (0.5 + seed.w * 0.5) + seed.x * 40.0), 0.6 * sin(uTime * 0.7 + seed.z * 30.0), cos(uTime * (0.4 + seed.y * 0.4) + seed.w * 50.0));
    float pulse = pow(0.5 + 0.5 * sin(uTime * (0.9 + seed.z * 0.8) + seed.w * 60.0), 3.0); size = 0.17; c = vec3(1.5, 2.1, 0.5) * uFly * (0.12 + pulse);`)
  const dust = specks(260, `vec3 k = seed.xyz * vec3(17.0, 4.4, 9.0) + vec3(uTime * (0.05 + seed.w * 0.06) - uBlown * 0.6, uTime * 0.03 * (seed.w - 0.4), sin(uTime * 0.2 + seed.x * 30.0) * 0.4); k = mod(k, vec3(17.0, 4.4, 9.0)); p = vec3(floor((cameraPosition.x - 8.5 - k.x) / 17.0 + 1.0) * 17.0 + k.x, uHeld.y - 1.6 + k.y, 2.4 - k.z);
    size = 0.012 + seed.w * 0.014; vec3 l = held(p) * glimpse(p.xz, uHeld.xz, 0) + stopped(p); c = l * (0.05 + 0.12 * seed.w);`, undefined, { uBlown: blown }, 'uniform float uBlown;')
  const leaves = specks(90, `vec3 k = seed.xyz * vec3(22.0, 3.4, 8.0) - vec3(uBlown * (1.0 + seed.w), sin(uBlown * 0.8 + seed.x * 30.0) * 0.4, uBlown * 0.12); k = mod(k, vec3(22.0, 3.4, 8.0)); p = vec3(floor((cameraPosition.x - 11.0 - k.x) / 22.0 + 1.0) * 22.0 + k.x, uHeld.y - 1.2 + k.y, 2.6 - k.z);
    size = 0.09 + seed.w * 0.07; vSpin = uBlown * (1.5 + seed.y * 2.0) + seed.x * 30.0; c = held(p) * vec3(0.30, 0.17, 0.08) * smoothstep(0.35, 0.8, uWind) * 0.9;`, 'vec2 q = gl_PointCoord - 0.5; float s = sin(vSpin), k = cos(vSpin); q = mat2(k, -s, s, k) * q; q.y *= 1.4 + 1.8 * abs(sin(vSpin * 0.7)); float a = smoothstep(0.42, 0.34, length(q));', { uBlown: blown }, 'uniform float uBlown;')
  const embers = specks(46, `float f = fract(uTime * (0.16 + seed.w * 0.16) + seed.x); p = uStop + vec3((seed.y - 0.5) * 0.7 + 0.25 * sin(f * 9.0 + seed.z * 20.0) - uWind * f * 2.2, f * (1.6 + 2.0 * seed.z), (seed.z - 0.5) * 0.5); size = 0.035; c = vec3(2.6, 0.95, 0.2) * uBlaze * (1.0 - f) * smoothstep(0.0, 0.1, f);`)
  const sparks = specks(14, `float f = 1.0 - uGlint; p = uHand + (seed.xyz - vec3(0.5, 0.2, 0.5)) * vec3(0.7, 0.6, 0.4) * f - vec3(0.0, 0.5 * f * f, 0.0); size = 0.03; c = vec3(3.0, 2.0, 1.0) * uGlint * step(0.02, uGlint);`, undefined, { uHand: hand, uGlint: glint }, 'uniform vec3 uHand; uniform float uGlint;')
  const all = [flies, dust, leaves, embers, sparks]; all.forEach((o) => { o.renderOrder = 3 })
  return { all, step(dt: number, wind: number, fire: boolean, spark: number, at: THREE.Vector3) { blown.value += dt * clamp(wind - 0.1) * 5.5; glint.value = spark; hand.value.copy(at); flies.visible = u.uFly.value > 0.01; embers.visible = fire; leaves.visible = wind > 0.35; sparks.visible = spark > 0.02 } }
}

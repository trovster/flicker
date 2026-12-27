import * as THREE from 'three'
import { TAU, clamp, ease, lerp, smooth } from '../sim/Maths.ts'
import type { Night } from '../sim/Night.ts'
import type { Thing } from '../sim/Them.ts'
import { Stance } from '../sim/Stance.ts'
import { ground, tread } from '../sim/World.ts'
import { at, ball, merge, rings, rod, round } from './Shapes.ts'
import type { Part } from './Shapes.ts'
import { burning, matt } from './Shade.ts'

/** A leg: hip to knee, knee to ankle, and the boot under it. The longest it goes, and how far a foot goes in front. */
const UPPER = 0.22, LOWER = 0.2, BOOT = 0.055, LEG = UPPER + LOWER - 0.004, STEP = 0.2, HIP = 0.48
const COAT = '#a3382b', SKIN = '#c9a58c', TROUSERS = '#23272b'
type V3 = THREE.Vector3
const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)

/** You: a child in a red coat, with no face to speak of. */
export class Walker {
  readonly body = new THREE.Group()
  /** Where the light comes from: the lens, or the middle of the flame. */
  readonly light = v3()
  /** Where the lighter is. */
  readonly spark = v3()
  private top = new THREE.Group()
  private head: THREE.Mesh
  private legs: { hip: THREE.Group; knee: THREE.Group; boot: THREE.Object3D; /** What it stands on, or stood on last. */ y: number; planted: boolean }[] = []
  private floor = 0
  private was = 1e3
  private torch: THREE.Mesh
  private stick: THREE.Mesh
  /** The stick itself, which turns in the hand. */
  private brand: THREE.Mesh
  private hand: THREE.Group
  private lens: THREE.MeshBasicMaterial
  private power = { value: 0 }
  private flame: THREE.Mesh
  private flash = { value: 0 }
  private lighter: THREE.Mesh
  private stance = new Stance()
  /** How far up the light is held: 0 is hanging by their side. */
  private raised = 1
  private cup = 0
  /** Seconds left of holding the lighter up. */
  private struck = 0

  constructor(scene: THREE.Scene) {
    const paint = matt(), { body, top } = this, mesh = (parts: readonly Part[]) => new THREE.Mesh(merge(parts), paint)
    top.add(mesh([[round(rings([[0.44, 0.205], [0.5, 0.21], [0.72, 0.165], [0.86, 0.13], [0.93, 0.06]], 10)), COAT], [round(rings([[0.86, 0.115], [0.95, 0.13], [1.02, 0.12]], 8)), COAT], [new THREE.BoxGeometry(0.17, 0.32, 0.27), '#4b4a3c', at(-0.225, 0.72, 0, 0, 0, 0.06)], [rod([-0.23, 0.93, -0.18], [-0.23, 0.93, 0.18], 0.062, 0.062, 8), '#6b6652']]))
    this.head = mesh([ball(0.14, 0.036, 0.105, 0, SKIN, [1, 1.05, 0.9], 3), ball(0.182, -0.022, 0.135, 0, COAT, [1, 1.05, 1], 3), [round(rings([[0, 0.12], [0.09, 0.07, -0.03], [0.17, 0.002, -0.1]], 8)), COAT, at(-0.125, 0.15, 0, 0, 0, 0.95)]]); this.head.position.y = 0.95; top.add(this.head)
    body.add(top); scene.add(body)
    for (const z of [-0.075, 0.075]) {
      const hip = new THREE.Group(), knee = new THREE.Group(); hip.position.set(0, HIP, z); knee.position.y = -UPPER; body.add(hip); const boot = mesh([[new THREE.BoxGeometry(0.17, 0.08, 0.1), '#17191b', at(0.03, -0.015, 0)]]); boot.position.y = -LOWER; this.legs.push({ hip, knee, boot, y: 0, planted: true })
      hip.add(mesh([[rod([0, 0, 0], [0, -0.23, 0], 0.075, 0.06, 7), TROUSERS]]), knee); knee.add(mesh([[rod([0, 0, 0], [0, -0.2, 0], 0.06, 0.05, 7), TROUSERS]]), boot)
    }
    const sleeve: Part[] = [[rod([0, 0, 0], [0.17, -0.09, 0], 0.055, 0.048, 7), COAT], [rod([0.17, -0.09, 0], [0.33, -0.02, 0], 0.048, 0.042, 7), COAT], ball(0.045, 0.35, -0.012, 0, SKIN)]
    this.torch = mesh([...sleeve, [rod([0.33, -0.01, 0], [0.52, 0, 0], 0.028, 0.03, 8), '#2b2f33'], [rod([0.5, 0, 0], [0.56, 0, 0], 0.03, 0.048, 8), '#3a3f44']]); this.torch.position.set(0, 0.8, 0.17); top.add(this.torch)
    this.lens = new THREE.MeshBasicMaterial(); this.torch.add(new THREE.Mesh(new THREE.CircleGeometry(0.043, 10).rotateY(Math.PI / 2).translate(0.562, 0, 0), this.lens))
    // A stick with rag round the end, held up and out.
    this.stick = mesh([[rod([0, 0, 0], [0.16, -0.05, 0], 0.055, 0.048, 7), COAT], [rod([0.16, -0.05, 0], [0.31, 0.09, 0], 0.048, 0.042, 7), COAT], ball(0.045, 0.33, 0.115, 0, SKIN)]); this.stick.position.set(0, 0.8, 0.17); top.add(this.stick)
    this.brand = mesh([[rod([-0.04, -0.175, 0], [0.09, 0.355, 0], 0.02, 0.022, 6), '#5d4a38'], [round(rings([[0, 0.02], [0.03, 0.042], [0.12, 0.045], [0.16, 0.02]], 7)), '#2a211b', at(0.07, 0.265, 0, 0, 0, -0.24)]]); this.brand.position.set(0.33, 0.115, 0); this.stick.add(this.brand)
    this.flame = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.5).translate(0, 0.65, 0), burning([[0, 0.92, 0], [0.05, 0.6, 0.2], [-0.05, 0.55, -0.25]], this.power, 2)); this.flame.scale.setScalar(0.5); this.flame.renderOrder = 4; scene.add(this.flame)
    this.hand = new THREE.Group(); this.hand.add(mesh([...sleeve, [rod([0.36, -0.03, 0.02], [0.38, 0.05, 0.02], 0.016, 0.016, 6), '#7d8a8c']])); this.hand.position.set(0, 0.8, -0.16); top.add(this.hand)
    this.lighter = new THREE.Mesh(this.flame.geometry, burning([[0, 0.9, 0]], this.flash, 3)); this.lighter.scale.setScalar(0.17); this.lighter.renderOrder = 4; scene.add(this.lighter)
  }

  /** `into` is how far through the hut's door they are, 0 to 1. */
  step(night: Night, t: number, dt: number, into = 0) {
    const { x, facing, aim, stride, flame } = night, { body, top } = this, fiery = night.carrying === 'flame', swing = Math.min(1, night.speed)
    const z = -2.9 * into; body.visible = into < 0.99
    // A light that's out hangs by their side. They still look where it would have pointed.
    this.struck = flame.glint > 0.02 || flame.state === 'catching' ? 0.7 : this.struck - dt; const busy = fiery && this.struck > 0, lit = busy || night.lit; this.raised = ease(this.raised, lit ? 1 : 0, lit ? 16 : 7, dt)
    this.stance.step(aim, swing > 0.1 ? facing : 0, into > 0, dt); const { way, look, twist } = this.stance; body.rotation.y = way
    const rise = this.climb(x, z, stride, swing, dt); body.position.set(x, this.floor, z)
    const hang = 0.35 * Math.sin(stride) * swing; top.rotation.y = look * lerp(0.4, 0.75, this.raised); this.head.rotation.y = look - top.rotation.y; top.rotation.z = -0.05 * swing - clamp(rise * 1.3, -0.1, 0.24) - (fiery ? 0.1 * night.shelter * smooth(0.25, 0.7, night.wind) : 0)
    this.torch.visible = !fiery; this.stick.visible = this.flame.visible = fiery; this.torch.rotation.y = this.stick.rotation.y = (twist - top.rotation.y) * this.raised
    this.torch.rotation.z = lerp(-1.35 - hang, 0, this.raised); this.stick.rotation.z = lerp(-1.65 - hang, 0, this.raised); this.brand.rotation.z = lerp(-0.7, 0, this.raised)
    // The other hand hangs, or cups the flame, or holds the lighter to it.
    this.cup = ease(this.cup, !fiery ? 0 : busy ? 1 : night.shelter * smooth(0.25, 0.7, night.wind) * 0.85 * this.raised, 9, dt)
    this.hand.rotation.set(0, lerp(0, this.stick.rotation.y - 0.35, this.cup), lerp(-1.35 + hang, 0.72, this.cup)); body.updateMatrixWorld(true)
    if (fiery) {
      this.brand.localToWorld(this.light.set(0.095, 0.385, 0)); this.flame.position.copy(this.light); this.power.value = flame.level; this.flame.position.y -= 0.03
      this.light.x += 0.05 * Math.sin(t * 6.1) + 0.03 * Math.sin(t * 9.7); this.light.y += 0.16 + 0.03 * Math.sin(t * 7.3); this.light.z += 0.05 * Math.sin(t * 5.3) // so that the shadows dance, but the light doesn't flash
      this.hand.localToWorld(this.spark.set(0.38, 0.06, 0.02))
    } else {
      const v = night.torch.level; this.lens.color.setRGB(4 * v, 4.4 * v, 4.6 * v); this.torch.localToWorld(this.light.set(0.58, 0, 0))
    }
    this.flash.value = flame.state === 'catching' && flame.level > 0 ? 0.9 : flame.glint; this.lighter.visible = fiery && this.flash.value > 0.03; this.lighter.position.copy(this.spark)
  }
  /** Puts each foot on whatever is under it, bends the legs to fit, and returns how far the body still has to go up. */
  private climb(x: number, z: number, stride: number, swing: number, dt: number) {
    const { legs } = this, ahead = Math.cos(this.stance.way), aside = -Math.sin(this.stance.way), under = (k: number) => tread(x + ahead * k, z + aside * k), jumped = Math.abs(x - this.was) > 1; this.was = x; if (jumped) { this.floor = under(0); for (const l of legs) l.y = this.floor }
    const feet = legs.map((l, i) => {
      const p = (((stride / TAU + i / 2) % 1) + 1) % 1, planted = p < 0.5 || swing < 0.12
      if (swing < 0.12) { l.y = ease(l.y, under(0), 14, dt); l.planted = true; return [0, l.y, l.y] as const }
      if (planted) { const k = STEP * (1 - 4 * p) * swing; if (!l.planted) l.y = under(k); l.planted = true; return [k, l.y, l.y] as const }
      // Swinging: from where it was to where it will land, over the edge of any step.
      const q = p * 2 - 1, land = under((STEP + 0.3 * (1 - q)) * swing), up = land > l.y; l.planted = false
      return [STEP * (1 - 2 * Math.cos(q * Math.PI / 2) ** 2) * swing, lerp(l.y, land, up ? smooth(0.05, 0.6, q) : smooth(0.4, 0.95, q)) + (0.06 + 0.45 * Math.abs(land - l.y)) * Math.sin(q * Math.PI) * swing, land] as const
    }), goal = (feet[0]![2] + feet[1]![2]) / 2, rise = goal - this.floor; this.floor = ease(this.floor, goal, 8, dt)
    const drop = 0.03 * swing + 0.022 * swing * Math.cos(stride * 2); legs.forEach(({ hip, knee, boot }, i) => {
      const [k, y] = feet[i]!, down = Math.min(-0.1, y + BOOT - this.floor - HIP + drop), d = clamp(Math.hypot(k, down), 0.16, LEG), bend = Math.acos(clamp((UPPER ** 2 + d * d - LOWER ** 2) / (2 * UPPER * d), -1, 1)), fold = Math.PI - Math.acos(clamp((UPPER ** 2 + LOWER ** 2 - d * d) / (2 * UPPER * LOWER), -1, 1))
      hip.position.y = HIP - drop; hip.rotation.z = Math.atan2(k, -down) + bend; knee.rotation.z = -fold; boot.rotation.z = fold - hip.rotation.z - 0.5 * Math.max(0, -k) / STEP * swing
    }); this.top.position.y = -drop; return rise
  }
}

const PALE = new THREE.Color('#ffe9c8'), MILK = new THREE.Color('#e6f0d2'), disc = new THREE.CircleGeometry(1, 14)
const eyes = (o: THREE.Object3D, m: THREE.Material, places: readonly (readonly [number, number, number])[]) => places.map(([x, y, z]) => { const e = new THREE.Mesh(disc, m); e.position.set(x, y, z); o.add(e); return e })
const shine = () => new THREE.MeshBasicMaterial({ color: '#fff', transparent: true, depthWrite: false })
/** Eyes shut for a moment, now and then. */
const wink = (t: number, sway: number) => Math.sin(t * 0.8 + sway * 2) > 0.995 ? 0.1 : 1

/** A tall smooth shape, mostly behind something, and two eyes. */
class Hood {
  readonly body = new THREE.Group()
  private show = { value: 0 }
  private lit = shine()
  private eyes: THREE.Mesh[]
  constructor(shape: THREE.BufferGeometry) { this.body.add(new THREE.Mesh(shape, matt({ show: this.show }))); this.eyes = eyes(this.body, this.lit, [[-0.105, 1.83, 0.33], [0.105, 1.83, 0.33]]); this.eyes.forEach((e, i) => { e.rotation.z = i ? 0.3 : -0.3 }) }
  step(q: Thing, t: number, eye: V3, x: number) {
    const { body } = this, d = Math.hypot(q.x - x, q.z), size = 1 + Math.max(0, d - 6) * 0.045; body.visible = q.out > 0.01; if (!body.visible) return
    this.show.value = q.out * 1.01; body.position.set(q.x, ground(q.x, q.z) + 0.04 * Math.abs(Math.sin(t * 2.2 + q.sway)) * Math.min(1, q.speed), q.z); body.rotation.set(0, Math.atan2(eye.x - q.x, eye.z - q.z) * 0.8 + 0.1 * Math.sign(x - q.x), 0.05 * Math.sin(t * 0.8 + q.sway))
    for (const e of this.eyes) e.scale.set(0.062 * size, 0.034 * size * wink(t, q.sway), 1); this.lit.opacity = q.out; this.lit.color.copy(PALE).multiplyScalar(1.7)
  }
}

const THIGH = 1.05, SHIN = 1.3, UP = v3(0, 1, 0)
/** Sets a bone, which is one metre tall, between two places. */
const span = (bone: THREE.Object3D, a: V3, b: V3) => { const d = b.clone().sub(a), l = d.length() || 1; bone.position.copy(a); bone.scale.set(1, l, 1); bone.quaternion.setFromUnitVectors(UP, d.divideScalar(l)) }
interface Foot { at: V3; from: V3; to: V3; /** How far through a step, or 1. */ t: number; fore: number; side: number }
/** Something long, on all fours, with its knees above its back and its head hanging. It puts one foot in front of another, wherever it's going. */
class Long {
  readonly body = new THREE.Group()
  private show = { value: 0 }
  private lit = shine()
  private trunk: THREE.Mesh
  private head = new THREE.Group()
  private neck: THREE.Mesh
  private bones: [THREE.Mesh, THREE.Mesh, THREE.Mesh][] = []
  private feet: Foot[] = []
  private eyes: THREE.Mesh[]
  private was = v3(1e3)
  private f = v3(1); private r = v3(0, 0, 1); private up = v3(0, 1, 0)
  constructor(shapes: Record<'trunk' | 'head' | 'neck' | 'thigh' | 'shin' | 'claw', THREE.BufferGeometry>) {
    const m = matt({ show: this.show }), mesh = (g: THREE.BufferGeometry) => { const o = new THREE.Mesh(g, m); this.body.add(o); return o }
    this.trunk = mesh(shapes.trunk); this.neck = mesh(shapes.neck); this.head.add(new THREE.Mesh(shapes.head, m)); this.body.add(this.head)
    this.eyes = eyes(this.head, this.lit, [[-0.075, 0.06, 0.15], [0.08, 0.05, 0.15], [-0.045, 0.125, 0.135], [0.05, 0.13, 0.13], [-0.12, 0.115, 0.1], [0.125, 0.1, 0.1]])
    for (const fore of [1, -1]) for (const side of [1, -1]) { this.bones.push([mesh(shapes.thigh), mesh(shapes.shin), mesh(shapes.claw)]); this.feet.push({ at: v3(), from: v3(), to: v3(), t: 1, fore, side }) }
  }
  step(q: Thing, t: number, dt: number, eye: V3, look: V3) {
    this.body.visible = q.out > 0.01; if (!this.body.visible) { this.was.set(1e3, 0, 0); return }
    this.show.value = q.out * 1.01; const { f, r, up, feet } = this, high = q.y > 0.05, crouch = Math.min(1, q.speed / 2), floor = ground(q.x, q.z)
    // On the ground it faces the way it's going. Up a tree it hangs head down.
    const goal = high ? [v3(0.12 * Math.sin(q.sway), -1, 0.1), v3(1, 0, 0), v3(0, 0.1, 1)] as const : [v3(Math.cos(q.heading), 0, Math.sin(q.heading)), v3(-Math.sin(q.heading), 0, Math.cos(q.heading)), v3(0, 1, 0)] as const
    const middle = v3(q.x, floor + (high ? q.y : 0.98 - 0.14 * crouch + 0.05 * Math.sin(t * 1.3 + q.sway)), q.z + (high ? 0.3 : 0)), jumped = middle.distanceTo(this.was) > 2.5; this.was.copy(middle)
    const k = jumped ? 1 : 1 - Math.exp(-8 * dt); f.lerp(goal[0], k).normalize(); up.lerp(goal[2], k).normalize(); r.crossVectors(f, up).normalize(); up.crossVectors(r, f)
    const place = (a: number, b: number, c: number) => middle.clone().addScaledVector(f, a).addScaledVector(r, b).addScaledVector(up, c)
    this.trunk.position.copy(middle); this.trunk.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(f, up, r))
    feet.forEach((foot, i) => {
      const home = high ? place(foot.fore * 0.95 + 0.1 * Math.sin(i * 5 + q.sway), foot.side * 0.42, -0.34) : place(foot.fore * 0.9 + 0.32 * crouch, foot.side * 0.78, 0); if (!high) home.y = ground(home.x, home.z)
      if (jumped) { foot.at.copy(home); foot.t = 1 }
      if (foot.t < 1) { foot.t = Math.min(1, foot.t + dt / (0.24 - 0.09 * crouch)); foot.at.lerpVectors(foot.from, foot.to, smooth(0, 1, foot.t)).addScaledVector(up, 0.22 * Math.sin(foot.t * Math.PI)) }
      else if (foot.at.distanceTo(home) > (high ? 0.5 : 0.36) && feet[(i + 2) % 4]!.t === 1 && feet[i ^ 1]!.t === 1) { foot.from.copy(foot.at); foot.to.copy(home); foot.t = 0 }
      const [thigh, shin, claw] = this.bones[i]!, hip = place(foot.fore * 0.4, foot.side * 0.14, 0.02), d = hip.distanceTo(foot.at), along = clamp((THIGH ** 2 - SHIN ** 2 + d * d) / (2 * d), 0.1, THIGH), rise = Math.sqrt(Math.max(0.02, THIGH ** 2 - along * along))
      const knee = hip.clone().lerp(foot.at, along / d), out = up.clone().addScaledVector(r, foot.side * 0.45).addScaledVector(f, foot.fore * 0.2), line = foot.at.clone().sub(hip).divideScalar(d); out.addScaledVector(line, -out.dot(line)).normalize(); knee.addScaledVector(out, rise)
      span(thigh, hip, knee); span(shin, knee, foot.at); claw.position.copy(foot.at); claw.rotation.y = Math.atan2(-f.z, f.x) - foot.side * 0.3
    })
    // The head hangs, and always looks at you, or through you.
    const nod = 0.07 * Math.sin(t * 0.9 + q.sway * 3), base = place(0.5, 0, 0.06), head = place(0.92, 0.1 * Math.sin(t * 0.5 + q.sway), high ? 0.16 : -0.16 + nod); this.head.position.copy(head); this.head.lookAt(look.x * 0.45 + eye.x * 0.55, eye.y * 0.4 + look.y * 0.6, eye.z * 0.55); this.head.rotateZ(0.35 * Math.sin(t * 0.37 + q.sway)); span(this.neck, base, head)
    const size = 1 + Math.max(0, middle.distanceTo(look) - 6) * 0.05; this.eyes.forEach((e, i) => { const s = [0.034, 0.036, 0.02, 0.022, 0.016, 0.015][i]! * size; e.scale.set(s, s * 0.8 * wink(t + i * 0.31, q.sway + i * 0.4), 1) }); this.lit.opacity = q.out; this.lit.color.copy(MILK).multiplyScalar(1.5)
  }
}

export class Company {
  private hoods: Hood[]
  private longs: Long[]
  constructor(scene: THREE.Scene) {
    const cloak = merge([[round(rings([[-0.4, 0.4], [0.4, 0.38], [1.2, 0.35], [1.75, 0.3], [2.05, 0.215], [2.2, 0.11], [2.25, 0.002]], 12)), '#0a0b0c']]), SOOT = '#15110f', bone = (a: number, b: number, c: number) => merge([[round(rings([[0, a], [0.5, b], [1, c]], 7)), SOOT], ball(a * 1.15, 0, 0, 0, SOOT, [1, 1, 1], 1)])
    const ribs: Part[] = [[round(rings([[-0.62, 0.02], [-0.5, 0.11], [-0.2, 0.13], [0.15, 0.2], [0.42, 0.19], [0.62, 0.05]], 9)), SOOT, at(0, 0, 0, 0, 0, -Math.PI / 2)]]; for (let i = 0; i < 8; i++) ribs.push([rod([-0.5 + i * 0.14, 0.12 + 0.012 * i, 0], [-0.56 + i * 0.14, 0.23 + 0.014 * i, 0], 0.03, 0.004, 4), SOOT])
    const skull = merge([ball(0.17, 0, 0.06, 0, SOOT, [0.92, 1, 0.86]), [round(rings([[-0.36, 0.012, 0, 0.1], [-0.2, 0.062, 0, 0.09], [0, 0.12, 0, 0.03]], 8)), SOOT], ...[-1, 1].map((s): Part => [rod([s * 0.1, 0.16, -0.06], [s * 0.17, 0.34, -0.2], 0.03, 0.006, 4), SOOT])]), claw = merge([-0.5, 0, 0.5].map((a): Part => [rod([0, 0.05, 0], [Math.cos(a) * 0.24, 0, -Math.sin(a) * 0.24], 0.026, 0.004, 4), SOOT]))
    const shapes = { trunk: merge(ribs), head: skull, neck: bone(0.075, 0.055, 0.07), thigh: bone(0.062, 0.05, 0.038), shin: bone(0.04, 0.032, 0.02), claw }
    this.hoods = Array.from({ length: 4 }, () => new Hood(cloak)); this.longs = Array.from({ length: 3 }, () => new Long(shapes)); for (const o of [...this.hoods, ...this.longs]) scene.add(o.body)
  }
  step(list: readonly Thing[], t: number, dt: number, eye: V3, you: V3) {
    const hoods = list.filter((q) => q.kind === 'hood'), longs = list.filter((q) => q.kind === 'long')
    this.hoods.forEach((o, i) => { const q = hoods[i]; if (q) o.step(q, t, eye, you.x); else o.body.visible = false }); this.longs.forEach((o, i) => { const q = longs[i]; if (q) o.step(q, t, dt, eye, you); else o.body.visible = false })
  }
}

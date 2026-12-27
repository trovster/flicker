import * as THREE from 'three'
import { FADE, fading } from '../sim/Light.ts'
import { clamp, ease, lerp, smooth } from '../sim/Maths.ts'
import { ENDING } from '../sim/Night.ts'
import type { Night } from '../sim/Night.ts'
import { FIRST_FIRE, HUT, STOPS, between, ground, path } from '../sim/World.ts'
import { Company, Walker } from './Bodies.ts'
import { Forest, drift } from './Forest.ts'
import { LIGHT, NOISE, Screen, Shadows, corners, tall, u } from './Shade.ts'

/** How dark, how misty and what colour each stretch is, from the checkpoint it starts at. */
const AIR: readonly (readonly [night: number, mist: number, tint: readonly [number, number, number]])[] = [[0.9, 1, [1, 1, 1]], [0.84, 1.05, [0.94, 1.03, 1.04]], [0.78, 1.25, [0.95, 1, 1.02]], [0.62, 1.1, [1, 0.98, 0.95]], [0.4, 0.95, [1.1, 0.98, 0.86]], [0.34, 1.05, [1.16, 0.95, 0.8]], [0.36, 1.2, [1.05, 0.98, 0.94]], [0.55, 1.05, [1, 1, 1]]]
const BACK = 14, FOV = 27
export interface Show { /** Where to look instead, on the title and the card. */ still?: boolean; /** 0 is black, 1 is as it is. */ lit: number; bright: number }

export class View {
  /** Where you are in the picture, from -1 to 1 each way, and its shape. */
  me = new THREE.Vector2()
  /** And where your light is. */
  held = new THREE.Vector2()
  readonly camera = new THREE.PerspectiveCamera(FOV, 1, 0.5, 100)
  private renderer: THREE.WebGLRenderer
  private forest: Forest
  private walker: Walker
  private them: Company
  private drift = drift()
  private shadows = new Shadows()
  private picture: THREE.WebGLRenderTarget
  private rays = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false })
  private small = [0, 1].map(() => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false }))
  private back = { value: new THREE.Matrix4() }
  private march: Screen; private bloom: Screen; private finish: Screen
  private back1 = BACK
  private eyeX: number
  private air = [1, 1, 1, 1, 1]
  private traced = -1
  private lamp = 1
  private rise = 0
  private time = 0
  private night: Night
  /** Pixels for each of the page's. It drops if the frames are slow. */
  private ratio: number
  private slow = 0; private count = 0
  private wide = 1; private high = 1

  constructor(canvas: HTMLCanvasElement, night: Night) {
    const phone = matchMedia('(pointer: coarse)').matches
    this.night = night; this.eyeX = night.x + 1.5; this.ratio = Math.min(devicePixelRatio, phone ? 1.5 : 1.75)
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' }); this.renderer.autoClear = false; this.renderer.setPixelRatio(1); this.renderer.info.autoReset = false
    this.forest = new Forest(night.trunks); this.walker = new Walker(this.forest.scene); this.them = new Company(this.forest.scene); this.forest.scene.add(...this.drift.all)
    this.picture = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: phone ? 2 : 4, depthTexture: new THREE.DepthTexture(1, 1, THREE.UnsignedIntType) })
    const uDepth = { value: this.picture.depthTexture }, uEye = { value: this.camera.position }, uBack = this.back
    // The sky goes in first, so that the edges of the trees are smoothed against it.
    const sky = new THREE.Mesh(corners, new THREE.ShaderMaterial({ uniforms: { ...u, uBack, uEye }, depthTest: false, depthWrite: false, vertexShader: 'uniform mat4 uBack; varying vec4 vW; void main() { vW = uBack * vec4(position.xy, 1.0, 1.0); gl_Position = vec4(position.xy, 1.0, 1.0); }', fragmentShader: `uniform vec3 uEye; varying vec4 vW; ${NOISE} ${LIGHT} void main() { gl_FragColor = vec4(beyond(normalize(vW.xyz / vW.w - uEye)), 1.0); }` })); sky.frustumCulled = false; sky.renderOrder = -1; this.forest.scene.add(sky)
    // The mist: walk along each ray and add up the light that gets to it.
    this.march = new Screen(LIGHT + /* glsl */`uniform highp sampler2D uDepth; uniform mat4 uBack; uniform vec3 uEye;
      void main() { vec4 q = uBack * vec4(vUv * 2.0 - 1.0, texture2D(uDepth, vUv).r * 2.0 - 1.0, 1.0); vec3 ray = q.xyz / q.w - uEye; float far = min(length(ray), uBack0 + 48.0); ray = normalize(ray);
        float dice = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))); vec3 sum = vec3(0.0);
        // Closest together near the light, because that's where it's bright.
        float mid = dot(uHeld - uEye, ray), off = max(length(uHeld - uEye - ray * mid), 0.25), a = atan(-mid, off), b = atan(far - mid, off);
        if (uBeam + uFlame > 0.004) { for (int i = 0; i < STEPS; i++) { float t = mid + off * tan(mix(a, b, (float(i) + dice) / float(STEPS))); vec3 p = uEye + ray * t, d = p - uHeld; float l = length(d), k = uBeam * cone(d / l), wisp = 0.45 + 1.1 * noise(p.xz * 0.35 + vec2(uTime * 0.16, p.y * 0.6 - uTime * 0.05));
            if (k + uFlame > 0.002) sum += (COLD * k * 0.6 * exp(-l * 0.06) * smoothstep(0.0, 0.7, l) / (1.0 + l * l * 0.22) + WAX * uFlame * (1.0 + 0.6 * dot(d / l, uAim)) * 0.062 * exp(-l * 0.42) / (1.0 + l * l * 0.16)) * wisp * glimpse(p.xz, uHeld.xz, 0) * (l * l + off * off) / off; }
          sum *= (b - a) * 0.0133 * 26.0 / float(STEPS) * uMist; }
        vec3 e = uStop - uEye; float m = clamp(dot(e, ray), 0.0, far), s = max(m - 7.0, 0.0), w = (min(m + 7.0, far) - s) / 10.0;
        if (uBlaze + uFallen > 0.0) for (int i = 0; i < 10; i++) { vec3 p = uEye + ray * (s + (float(i) + dice) * w), d = p - uStop; float l = length(d); sum += (WARM * uBlaze * 0.044 * exp(-l * 0.62) + COLD * uFallen * 0.075 * fallen(d / l) * smoothstep(0.0, 0.5, l) * exp(-l * 0.16) / (1.0 + l * l * 0.10) + FLY * uFly * 0.012 * exp(-l * 0.7)) * glimpse(p.xz, uStop.xz, 1) * w; }
        e = uGlowAt - uEye; m = min(dot(e, ray), far); sum += vec3(1.0, 0.5, 0.17) * uGlow * 0.20 * exp(-length(uEye + ray * m - uGlowAt) * 0.75);
        gl_FragColor = vec4(sum, 1.0); }`.replaceAll('STEPS', phone ? '18' : '26'), { ...u, uDepth, uBack, uEye })
    this.bloom = new Screen(/* glsl */`uniform sampler2D uFrom; uniform vec2 uStep; uniform float uFirst;
      void main() { vec3 s = vec3(0.0); if (uFirst > 0.5) { for (int i = 0; i < 16; i++) s += min(max(texture2D(uFrom, vUv + (vec2(i % 4, i / 4) - 1.5) * uStep).rgb - 0.6, vec3(0.0)), vec3(2.0)) / 16.0; } else for (int i = -5; i <= 5; i++) { float f = float(i); s += texture2D(uFrom, vUv + uStep * f).rgb * exp(-f * f * 0.10) * 0.18; } gl_FragColor = vec4(s, 1.0); }`, { uFrom: { value: null }, uStep: { value: new THREE.Vector2() }, uFirst: { value: 0 } })
    this.finish = new Screen(/* glsl */`uniform sampler2D uPicture, uRays, uBloom; uniform vec2 uTexel; uniform float uTime, uAspect, uLit, uBright;
      void main() { vec3 c = texture2D(uPicture, vUv).rgb;
        vec3 r = vec3(0.0); for (int i = 0; i < 9; i++) r += texture2D(uRays, vUv + (vec2(i % 3, i / 3) - 1.0) * uTexel * 1.2).rgb; c += r / 9.0 + texture2D(uBloom, vUv).rgb * 0.9;
        vec2 v = (vUv - 0.5) * vec2(min(1.0, uAspect * 0.8), 1.0); c *= smoothstep(1.05, 0.22, length(v)) * smoothstep(-0.12, 0.26, vUv.y) * uLit;
        c = 1.0 - exp(-c * 2.3 * uBright); c = pow(c, vec3(1.0 / 2.05)); c = mix(vec3(dot(c, vec3(0.3, 0.59, 0.11))), c, 0.92); c += (hash(gl_FragCoord.xy + fract(uTime) * 61.0) - 0.5) * 0.016; gl_FragColor = vec4(c, 1.0); }`,
      { uTime: u.uTime, uPicture: { value: this.picture.texture }, uBloom: { value: this.small[0]!.texture }, uRays: { value: this.rays.texture }, uTexel: { value: new THREE.Vector2() }, uAspect: { value: 1 }, uLit: { value: 1 }, uBright: { value: 1 } })
    // iOS hides the canvas while it turns, so size the picture from the canvas and not from the window.
    new ResizeObserver(() => { const { clientWidth: w, clientHeight: h } = canvas; if (w && h) { this.wide = w; this.high = h; this.fit() } }).observe(canvas)
  }
  private fit() {
    const { camera, wide, high, ratio, finish } = this, W = Math.max(2, Math.round(wide * ratio)), H = Math.max(2, Math.round(high * ratio)), half = Math.tan(THREE.MathUtils.degToRad(FOV / 2))
    camera.aspect = wide / high; this.back1 = Math.max(BACK, 7.6 / (2 * half * camera.aspect)); u.uBack0.value = this.back1; camera.far = this.back1 + 60; camera.updateProjectionMatrix(); tall.value = H / (2 * half)
    this.renderer.setSize(W, H, false); this.picture.setSize(W, H); this.rays.setSize(W >> 1, H >> 1); this.small.forEach((k) => k.setSize(Math.max(1, W >> 3), Math.max(1, H >> 3))); finish.uniforms.uTexel!.value.set(2 / W, 2 / H); finish.uniforms.uAspect!.value = camera.aspect
  }
  /** A new night, or the same one from another place. */
  look(night: Night) { this.night = night; this.eyeX = night.x + 1.5; this.lamp = 1; this.traced = -1 }

  /** `real` is how long the last frame took, to see whether they are too slow. */
  frame(dt: number, real: number, { still, lit, bright }: Show) {
    const { night, camera, renderer, forest, walker, air } = this, { x } = night; this.time += dt; const t = this.time, ending = night.phase === 'ending' || night.phase === 'over', since = night.phase === 'over' ? 99 : night.since
    if (real > 0 && real < 0.2) { this.slow += real; if (++this.count === 50) { const each = this.slow / 50; this.slow = this.count = 0; if (each > 0.0215 && this.ratio > 0.7) { this.ratio = Math.max(0.7, this.ratio * 0.85); this.fit() } } }

    walker.step(night, t, dt, ending ? clamp((since - ENDING.open - 0.5) / (ENDING.shut - ENDING.open - 0.7)) : 0)
    // The camera leans the way you're going and looking, and at the end it goes as close as the window.
    const near = ending ? smooth(ENDING.shut - 1.5, ENDING.out + 2.5, since) : 0, back = lerp(this.back1, Math.min(this.back1, 9.5), near), y = path(x), wide = Math.min(1, camera.aspect)
    this.eyeX = ending ? lerp(this.eyeX, HUT.x + 0.35, 1 - Math.exp(-0.7 * dt)) : ease(this.eyeX, still ? x + 3.4 * smooth(0.6, 1.4, camera.aspect) : Math.max(4, x + (night.facing * 0.8 + Math.cos(night.aim) * 1.5) * wide), 1.7, dt); if (Math.abs(this.eyeX - x) > 9) this.eyeX = x + 1.5
    this.rise = ease(this.rise, still && camera.aspect < 1 ? 2.6 : 0, 1.2, dt) // held upright, the title goes above you
    camera.position.set(this.eyeX, y + this.rise + 1.95 + (this.back1 - BACK) * 0.12, back); camera.lookAt(this.eyeX, y + this.rise + 2.05 + (this.back1 - BACK) * 0.05, 0); camera.updateMatrixWorld()
    const me = new THREE.Vector3(x, y + 0.85, 0).project(camera); this.me.set(me.x, me.y); me.copy(walker.light).project(camera); this.held.set(me.x, me.y)

    // The lights.
    const { torch, flame } = night, fiery = night.carrying === 'flame', to = ending && since > ENDING.shudder ? (since > ENDING.out ? 0 : fading(since - ENDING.shudder, night.steady)) : 1; this.lamp += clamp(to - this.lamp, -dt / FADE, dt / FADE)
    u.uTime.value = t; u.uWind.value = night.wind; u.uHeld.value.copy(walker.light); u.uAim.value.set(Math.cos(night.aim), fiery ? 0 : 0.035, Math.sin(night.aim)).normalize()
    u.uBeam.value = fiery ? 0 : torch.level; u.uFlame.value = fiery ? flame.level * (0.97 + 0.03 * Math.sin(t * 4.3)) + (night.lit ? 0 : 0.05 * flame.glint) : 0
    const at = STOPS.reduce((best, s, i) => i && i < 7 && Math.abs(s.x - this.eyeX) < Math.abs(STOPS[best]!.x - this.eyeX) ? i : best, 1), stop = STOPS[at]!, close = Math.abs(stop.x - this.eyeX) < 26, fire = at >= FIRST_FIRE
    if (fire) u.uStop.value.set(stop.x, ground(stop.x, stop.z) + 0.6, stop.z); else { u.uStop.value.copy(forest.torchAt.get(at)!); u.uLying.value.copy(forest.lying.get(at)!) }
    u.uBlaze.value = fire && close ? 0.94 + 0.03 * Math.sin(t * 4.1) + 0.03 * Math.sin(t * 2.7) : 0; u.uFallen.value = !fire && close ? 0.9 : 0; u.uFly.value = !fire && close ? 1 : 0
    const home = this.eyeX > 190; u.uGlowAt.value.set(home ? HUT.x + 0.9 : 3.1, home ? ground(HUT.x, -4) + 1.9 : ground(3, -2.6) + 0.9, home ? -2.2 : -1.9); u.uGlow.value = home ? (this.eyeX > HUT.x - 30 ? this.lamp : 0) : this.eyeX < 34 ? 0.5 : 0
    // The air changes along the way.
    { const i = Math.max(0, STOPS.findLastIndex((s) => s.x < this.eyeX)), a = AIR[i]!, b = AIR[Math.min(7, i + 1)]!, k = i < 7 ? smooth(0, 1, (this.eyeX - STOPS[i]!.x) / (STOPS[i + 1]!.x - STOPS[i]!.x)) : 0, mix = (p: number, q: number) => lerp(p, q, k); air[0] = mix(a[0], b[0]); air[1] = mix(a[1], b[1]); for (const c of [0, 1, 2] as const) air[2 + c] = mix(a[2][c], b[2][c]) }
    u.uNight.value = air[0]! * (0.42 + 0.58 * night.level); u.uMist.value = air[1]!; u.uTint.value.setRGB(air[2]!, air[3]!, air[4]!)
    const nearby = between(night.trunks, u.uHeld.value.x - 40, u.uHeld.value.x + 40); this.shadows.trace(0, u.uHeld.value.x, u.uHeld.value.z, 40, nearby); if (this.traced !== at) { this.traced = at; this.shadows.trace(1, u.uStop.value.x, u.uStop.value.z, 26, between(night.trunks, stop.x - 27, stop.x + 27)) }

    this.them.step(night.them.list, t, dt, camera.position, walker.light); forest.update(t, night.wind, this.eyeX, ending ? smooth(ENDING.open, ENDING.open + 1.1, since) * smooth(ENDING.shut, ENDING.shut - 0.25, since) : 0, this.lamp, ending ? smooth(ENDING.eyes, ENDING.eyes + 0.5, since) : 0)
    this.drift.step(dt, night.wind, fire && close, fiery ? flame.glint : 0, walker.spark)

    this.back.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse); const { picture, rays, small, bloom, march, finish } = this; renderer.info.reset(); renderer.setRenderTarget(picture); renderer.setClearColor('#000', 1); renderer.clear(); renderer.render(forest.scene, camera)
    march.draw(renderer, rays)
    const f = bloom.uniforms, { width: W, height: H } = small[0]!; for (const [from, target, sx, sy, first] of [[picture, 0, 0.25 / W, 0.25 / H, 1], [small[0]!, 1, 1.2 / W, 0, 0], [small[1]!, 0, 0, 1.2 / H, 0]] as const) { f.uFrom!.value = from.texture; f.uStep!.value.set(sx, sy); f.uFirst!.value = first; bloom.draw(renderer, small[target]!) }
    finish.uniforms.uLit!.value = lit; finish.uniforms.uBright!.value = bright; finish.draw(renderer)
  }
  get info() { const { render } = this.renderer.info; return { calls: render.calls, triangles: render.triangles, ratio: this.ratio } }
}

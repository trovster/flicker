import * as THREE from 'three'
import type { Trunk } from '../sim/World.ts'

/** What every shader knows about the night. There's only ever one of it. */
export const u = {
  uBlocks: { value: null as THREE.Texture | null }, uTime: { value: 0 }, uWind: { value: 0.1 }, uBack0: { value: 14 },
  /** How much of the sky there is, how thick the mist is, and what colour they are. */
  uNight: { value: 1 }, uMist: { value: 1 }, uTint: { value: new THREE.Color(1, 1, 1) },
  /** The light you carry: where, which way, and how bright as a torch or as a flame. */
  uHeld: { value: new THREE.Vector3() }, uAim: { value: new THREE.Vector3(1, 0, 0) }, uBeam: { value: 0 }, uFlame: { value: 0 },
  /** The checkpoint: a camp fire, or a fallen torch with fireflies round it. */
  uStop: { value: new THREE.Vector3() }, uLying: { value: new THREE.Vector3(1, 0, 0) }, uBlaze: { value: 0 }, uFallen: { value: 0 }, uFly: { value: 0 },
  /** The lamp in the tent, or in the hut. */
  uGlowAt: { value: new THREE.Vector3() }, uGlow: { value: 0 },
}

export const NOISE = /* glsl */`
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p) { vec2 i = floor(p), f = p - i; f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
`
/** Trunks are upright, so one distance for each direction round a light is all its shadows need. A row for each light. */
const BINS = 2048
const bearing = (x: number, z: number) => { const a = (x / (Math.abs(x) + Math.abs(z) + 1e-6) + 1) * 0.25; return z >= 0 ? a : 1 - a }
export class Shadows {
  private data = new Float32Array(BINS * 2)
  private map = new THREE.DataTexture(this.data, BINS, 2, THREE.RedFormat, THREE.FloatType)
  constructor() { u.uBlocks.value = this.map }
  trace(row: 0 | 1, x: number, z: number, reach: number, trunks: readonly Trunk[]) {
    const from = row * BINS; this.data.fill(1e6, from, from + BINS)
    for (const t of trunks) {
      const dx = t.x - x, dz = t.z - z, d = Math.hypot(dx, dz); if (d > reach || d < t.r + 0.05) continue
      const a = Math.atan2(dz, dx), h = Math.asin(t.r / d), start = bearing(Math.cos(a + h), Math.sin(a + h)); let end = bearing(Math.cos(a - h), Math.sin(a - h)); if (end < start) end += 1
      for (let i = Math.floor(start * BINS); i <= Math.floor(end * BINS); i++) { const k = from + i % BINS; if (d < this.data[k]!) this.data[k] = d }
    }
    this.map.needsUpdate = true
  }
}

export const LIGHT = /* glsl */`
uniform highp sampler2D uBlocks; uniform vec3 uHeld, uAim, uStop, uLying, uGlowAt, uTint;
uniform float uBeam, uFlame, uBlaze, uFallen, uFly, uGlow, uTime, uNight, uBack0, uMist, uWind;
const vec3 COLD = vec3(0.86, 0.96, 1.0), WAX = vec3(1.0, 0.76, 0.40), WARM = vec3(1.0, 0.44, 0.13), FLY = vec3(0.70, 0.95, 0.32);
float bearing(vec2 d) { float a = (d.x / (abs(d.x) + abs(d.y) + 1e-6) + 1.0) * 0.25; return d.y >= 0.0 ? a : 1.0 - a; }
float opening(float bin, float r, int row) { return step(r, texelFetch(uBlocks, ivec2(int(mod(bin, ${BINS}.0)), row), 0).r); }
float seen(vec2 p, vec2 light, int row) { vec2 d = p - light; float r = length(d), k = bearing(d) * ${BINS}.0, b = floor(k), f = k - b;
  return (opening(b - 2.0, r, row) * (1.0 - f) + opening(b - 1.0, r, row) + opening(b, r, row) + opening(b + 1.0, r, row) + opening(b + 2.0, r, row) * f) * 0.25; }
float glimpse(vec2 p, vec2 light, int row) { vec2 d = p - light; return opening(floor(bearing(d) * ${BINS}.0), length(d), row); }
float cone(vec3 d) { float c = dot(d, uAim); return smoothstep(0.930, 0.972, c) * 0.45 + smoothstep(0.966, 0.992, c) * 0.75; }
float fallen(vec3 d) { float c = dot(d, uLying); return smoothstep(0.80, 0.95, c) * 0.5 + smoothstep(0.93, 0.985, c) * 0.6; }
vec3 held(vec3 p) { vec3 d = p - uHeld; float l = length(d), q = l * l; return COLD * uBeam * (cone(d / l) * 30.0 / (3.5 + q * 0.13) + 0.16 / (0.4 + q)) + WAX * uFlame * (1.0 + 0.55 * dot(d / l, uAim)) * 11.0 / (3.4 + q + 0.07 * q * l); }
vec3 stopped(vec3 p) { vec3 d = p - uStop; float q = dot(d, d), l = sqrt(q); return WARM * uBlaze * 16.0 / (2.0 + q + 0.02 * q * l) + COLD * uFallen * (fallen(d / l) * 20.0 / (3.0 + q * 0.25) + 0.5 / (0.4 + q)) + FLY * uFly * 2.2 / (2.0 + q); }
vec3 glow(vec3 p) { vec3 d = p - uGlowAt; float q = dot(d, d); return vec3(1.0, 0.55, 0.2) * uGlow * 7.0 / (2.5 + q) * smoothstep(-1.5, 0.8, d.z); }
/** The night behind the trees: palest low down, and where the moon is somewhere behind it. */
vec3 beyond(vec3 rd) { float low = exp(-abs(rd.y - 0.04) * 5.5), moon = exp(-dot(rd.xy - vec2(0.13, 0.17), rd.xy - vec2(0.13, 0.17)) * 16.0); return (vec3(0.006, 0.010, 0.013) + vec3(0.022, 0.036, 0.043) * low + vec3(0.115, 0.165, 0.180) * moon) * uNight * uTint; }
float mist(float d, float k) { return mix(k - k * exp(-pow(max(d - uBack0 + 1.0, 0.0) * 0.042 * uMist, 1.25)), 1.0, smoothstep(30.0, 44.0, d - uBack0)); }
`

const vertexShader = /* glsl */`
uniform float uTime, uWind; varying vec3 vP, vN, vC;
void main() { mat4 m = modelMatrix;
#ifdef USE_INSTANCING
  m = m * instanceMatrix;
#endif
  vec4 w = m * vec4(position, 1.0);
#ifdef SWAY
  { float h = max(position.y, 0.0), t = uTime * 1.3 + w.x * 0.35 + w.z * 0.6; w.x -= SWAY * h * h * (uWind * 1.5 + (0.25 + uWind) * sin(t * (1.0 + uWind))); w.z += SWAY * h * h * 0.4 * sin(t * 1.4); }
#endif
  vP = w.xyz; vN = mat3(m) * normal; vC = color; gl_Position = projectionMatrix * viewMatrix * w; }`

/**
 * Matt and cold, like chalk on slate. `surface` can change the colour `c`, the normal `n` or the glow `shine` first. `show` is for things that
 * aren't always there: they stay black, whatever the mist does.
 */
export function matt({ surface = '', sway = 0, show }: { surface?: string; sway?: number; show?: { value: number } } = {}) {
  return new THREE.ShaderMaterial({
    uniforms: { ...u, ...(show && { uShow: show }) }, vertexColors: true, vertexShader, side: show ? THREE.FrontSide : THREE.DoubleSide, defines: sway ? { SWAY: sway.toFixed(4) } : {},
    fragmentShader: /* glsl */`varying vec3 vP, vN, vC; ${NOISE} ${LIGHT} ${show ? 'uniform float uShow;' : ''}
    void main() { vec3 n = normalize(vN) * (gl_FrontFacing ? 1.0 : -1.0), c = min(vC, vec3(1.0)), shine = max(vC - 1.0, vec3(0.0)); ${show ? 'if (hash(gl_FragCoord.xy) > uShow) discard;' : ''} ${surface}
      vec3 l = (vec3(0.030, 0.043, 0.050) * (0.55 + 0.45 * n.y) + vec3(0.02, 0.03, 0.034) * max(dot(n, vec3(0.35, 0.45, -0.82)), 0.0) * 2.0) * uNight * uTint;
      vec3 t = held(vP); if (t.r > 0.0005) l += t * (max(dot(n, normalize(uHeld - vP)), 0.0) * 0.85 + 0.15) * seen(vP.xz, uHeld.xz, 0);
      t = stopped(vP); if (t.r > 0.0005) l += t * (max(dot(n, normalize(uStop - vP)), 0.0) * 0.85 + 0.15) * seen(vP.xz, uStop.xz, 1);
      l += glow(vP) * (max(dot(n, normalize(uGlowAt - vP)), 0.0) * 0.8 + 0.2);
      vec3 v = vP - cameraPosition; float d = length(v), m = mist(d, ${show ? '0.3' : '0.75 + 0.25 * exp(-max(vP.y, 0.0) * 0.25)'});
      gl_FragColor = vec4(mix(c * l + shine, beyond(v / d), m), 1.0); }`,
  })
}

/** A flame on a flat square, a height of 1 with its foot at the middle of the bottom. The leaning ones make a camp fire. */
export function burning(tongues: readonly (readonly [x: number, height: number, lean: number])[], power: { value: number }, seed = 1) {
  return new THREE.ShaderMaterial({
    uniforms: { ...u, uPower: power }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, defines: { SEED: seed.toFixed(1) },
    vertexShader: 'varying vec2 vQ; void main() { vQ = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */`varying vec2 vQ; uniform float uTime, uWind, uPower; ${NOISE}
    vec3 burn(vec2 q, float lean, float seed) { if (q.y < -0.12 || q.y > 1.2) return vec3(0.0);
      q.x += (lean + uWind * 1.1) * q.y * abs(q.y); q.x -= 0.10 * q.y * q.y * sin(q.y * 4.0 - uTime * 5.0 + seed) + (noise(vec2(q.x * 2.5 + seed, q.y * 2.6 - uTime * 2.6)) - 0.5) * 0.34 * q.y * abs(q.y);
      float w = 0.62 * sqrt(max(q.y + 0.1, 0.0)) * pow(max(1.05 - q.y, 0.0), 1.15) * 1.0, d = w - abs(q.x);
      vec3 c = mix(vec3(0.75, 0.16, 0.02), vec3(1.5, 0.66, 0.10), smoothstep(0.0, 0.10, d)); c = mix(c, vec3(3.4, 2.5, 1.15), smoothstep(0.07, 0.24, d - 0.10 * q.y)); return c * smoothstep(0.0, 0.035, d); }
    void main() { vec3 c = vec3(0.0); float k = 0.35 + 0.65 * uPower;
      ${tongues.map(([x, h, lean], i) => `c = max(c, burn((vQ - vec2(${x.toFixed(3)}, 0.0)) / (${h.toFixed(3)} * k * (0.95 + 0.09 * sin(uTime * ${(2.1 + i).toFixed(1)} + ${(i * 2).toFixed(1)} + SEED))), ${lean.toFixed(3)}, SEED * 5.0 + ${(i * 3.7).toFixed(1)}));`).join('\n      ')}
      gl_FragColor = vec4(c * smoothstep(0.0, 0.25, uPower), 1.0); }`,
  })
}

/** Loose specks: `where` sets the position `p`, the `size` in metres and the colour `c`, from four random numbers in `seed`. */
export function specks(count: number, where: string, look = 'float a = smoothstep(0.5, 0.0, length(gl_PointCoord - 0.5)); a *= a;', uniforms: Record<string, THREE.IUniform> = {}, extra = '') {
  const g = new THREE.BufferGeometry(), seeds = new Float32Array(count * 4).map(() => Math.random()); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3)); g.setAttribute('seed', new THREE.BufferAttribute(seeds, 4))
  const o = new THREE.Points(g, new THREE.ShaderMaterial({
    uniforms: { ...u, uTall: tall, ...uniforms }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */`attribute vec4 seed; varying vec3 vColour; varying float vSpin; uniform float uTall; ${extra} ${NOISE} ${LIGHT}
    void main() { vec3 p = vec3(0.0), c = vec3(0.0); float size = 0.02; vSpin = 0.0; ${where} vColour = c; vec4 v = viewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * v; gl_PointSize = max(c.r + c.g > 0.002 ? 1.6 : 0.0, size * uTall / -v.z); }`,
    fragmentShader: `varying vec3 vColour; varying float vSpin; void main() { ${look} gl_FragColor = vec4(vColour * a, 1.0); }`,
  })); o.frustumCulled = false; return o
}
/** Pixels to a metre, one metre away. */
export const tall = { value: 1000 }

export const corners = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3))
const flat = new THREE.OrthographicCamera()
/** A shader that covers the whole picture. */
export class Screen {
  readonly uniforms: Record<string, THREE.IUniform>
  private mesh: THREE.Mesh
  constructor(fragment: string, uniforms: Record<string, THREE.IUniform>) {
    this.uniforms = uniforms; this.mesh = new THREE.Mesh(corners, new THREE.ShaderMaterial({ vertexShader: 'varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: `varying vec2 vUv; ${NOISE} ${fragment}`, uniforms, depthTest: false, depthWrite: false })); this.mesh.frustumCulled = false
  }
  draw(renderer: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget | null = null) { renderer.setRenderTarget(target); renderer.render(this.mesh, flat) }
}

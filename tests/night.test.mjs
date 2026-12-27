import assert from 'node:assert/strict'
import { after, describe, test } from 'node:test'
import { modules } from './harness.mjs'

const { server, result: [{ Night, ENDING }, { Torch, Flame, FADE }, { pilot }, { STOPS, DOOR, FIRST_FIRE, forest, ground, path, tread }, { lights, safeAt }, { TAU, rng }, { Stance }] } = await modules(['sim/Night', 'sim/Light', 'sim/Pilot', 'sim/World', 'sim/Them', 'sim/Maths', 'sim/Stance'])
after(() => server.close())
const DT = 1 / 30, still = { walk: 0, quick: false, press: false }
/** Walks a night to its end, or for `limit` seconds. */
function walk(seed, careful, { stop = 0, limit = 1500, each } = {}) {
  const night = new Night(seed, stop), log = []
  for (let t = 0; t < limit && night.phase !== 'over'; t += DT) { night.happened.length = 0; night.step(DT, pilot(night, careful)); log.push(...night.happened); each?.(night) }
  return { night, log }
}

describe('the light is safe to look at', () => {
  // How often it turns round in any one second, and the fastest it moves.
  const check = (levels, name) => {
    const turns = []; let way = 0
    let end = levels[0], at = 0 // the last peak or dip; anything under a twentieth isn't a flash
    levels.forEach((v, i) => { if (!i) return; const d = v - levels[i - 1]; assert.ok(Math.abs(d) <= DT / FADE + 1e-9, `${name} jumps by ${d}`); if ((v - end) * way >= 0) { end = v; at = i } if (Math.abs(v - end) > 0.05) { turns.push(at); way = Math.sign(v - end); end = v; at = i } })
    for (const i of turns) assert.ok(turns.filter((j) => j >= i && j < i + 1 / DT).length <= 3, `${name} turns round more than three times in a second`)
  }
  test('for 60 whole nights, careful and careless', () => { for (let seed = 1; seed <= 30; seed++) for (const careful of [true, false]) { const levels = []; walk(seed, careful, { limit: 400, each: (n) => { if (n.phase === 'walking') levels.push(n.level); else levels.length = 0 } }); check(levels, `seed ${seed}`) } })
  test('however fast the button is hammered', () => {
    for (const light of [new Torch(rng(3)), new Flame()]) for (const steady of [false, true]) { const levels = []; let glints = [], was = 0; for (let i = 0; i < 9000; i++) { i % 7 ? light.press() : light.toggle(); light.step(DT, { quick: true, safe: false, steady, wind: 0, sheltered: false }); levels.push(light.level); if (light.glint > was) glints.push(i); was = light.glint ?? 0 } check(levels, light.constructor.name); for (const i of glints) assert.ok(glints.filter((j) => j >= i && j < i + 30).length <= 3) }
  })
})

describe('the two lights', () => {
  const around = { quick: false, safe: false, steady: false, wind: 0, sheltered: false }
  const until = (light, moment, press) => { for (let t = 0; t < 120; t += DT) { const said = [press && light.press(), light.step(DT, around)]; if (said.includes(moment)) return t } assert.fail(`never ${moment}`) }
  test('a torch shudders, cuts out, and stays out until it is switched on', () => { const t = new Torch(rng(1)); t.press(); until(t, 'shudder'); assert.ok(until(t, 'cut') > 1.5); for (let i = 0; i < 300; i++) t.step(DT, around); assert.equal(t.level, 0); t.press(); for (let i = 0; i < 9; i++) t.step(DT, around); assert.ok(t.level > 0.6) })
  test('a flame dims, goes out, and takes one press to light, but longer than a torch', () => { const f = new Flame(); f.light(); for (let i = 0; i < 60; i++) f.step(DT, around); const bright = f.level; until(f, 'shudder'); assert.ok(f.level < bright * 0.6); until(f, 'cut'); for (let i = 0; i < 90; i++) f.step(DT, around); assert.equal(f.state, 'out'); assert.equal(f.press(), 'spark'); const took = until(f, 'lit'); assert.ok(took > 1.5 && took < 3, `${took} s`) })
  test('wind puts a flame out, unless it is sheltered', () => { for (const sheltered of [true, false]) { const f = new Flame(); f.light(); for (let i = 0; i < 60; i++) f.step(DT, { ...around, wind: 1, sheltered }); assert.equal(f.state, sheltered ? 'lit' : 'out') } })
  test('either can be put out, and lit again', () => { const t = new Torch(rng(1)); t.press(); for (let i = 0; i < 60; i++) t.step(DT, around); assert.equal(t.toggle(), 'off'); const left = t.charge; for (let i = 0; i < 60; i++) t.step(DT, around); assert.equal(t.level, 0); assert.equal(t.charge, left); assert.equal(t.toggle(), 'lit'); const f = new Flame(); f.light(); assert.equal(f.toggle(), 'doused'); for (let i = 0; i < 60; i++) f.step(DT, around); assert.equal(f.level, 0); assert.equal(f.toggle(), 'spark') })
  test('pressing again while a flame catches doesn’t put it straight back out', () => { const f = new Flame(); for (let i = 0; i < 80; i++) { if (i % 15 === 0) f.toggle(); f.step(DT, around) } assert.equal(f.state, 'lit'); for (let i = 0; i < 60; i++) f.step(DT, around); assert.equal(f.toggle(), 'doused') })
  test('neither fails beside a checkpoint', () => { for (const light of [new Torch(rng(2)), new Flame()]) { light.press(); light.light?.(); for (let i = 0; i < 6000; i++) light.step(DT, { ...around, safe: true, wind: 1 }); assert.ok(light.level > 0.5) } })
})

describe('the rules', () => {
  test('a hood that is lit never moves towards you, and nothing comes inside a checkpoint’s light', () => {
    for (let seed = 1; seed <= 12; seed++) walk(seed, seed % 2 === 0, { limit: 420, each: (n) => {
      if (n.phase !== 'walking') return
      for (const t of n.them.list) if (t.out > 0.5) assert.ok(!safeAt(t.x, -0.6), `seed ${seed}: ${t.kind} at ${t.x}, ${t.z}`)
      if (n.home) assert.ok(n.nearest > 0.6, `seed ${seed}: ${n.nearest} away at ${n.x}`)
    } })
    const n = new Night(1); n.torch.press(); n.x = 30; for (let i = 0; i < 20; i++) n.step(DT, { ...still, aim: 0 }); const t = n.them.list[0]; Object.assign(t, { x: 36, z: 0, wait: 0, out: 1, lit: 0 }); const trunks = []
    assert.ok(lights({ x: 30, kind: 'torch', on: true, aim: 0, reach: 0 }, trunks, 36, 0)); assert.ok(!lights({ x: 30, kind: 'torch', on: true, aim: 0, reach: 0 }, trunks, 24, 0)); n.step(DT, { ...still, aim: 0 }); assert.equal(t.x, 36)
  })
  test('nothing reaches somebody who switches the light straight back on', () => { for (let seed = 1; seed <= 20; seed++) { const { night } = walk(seed, true); assert.equal(night.phase, 'over', `seed ${seed} stuck at ${night.x}`); assert.ok(night.caught <= 2, `seed ${seed}: caught ${night.caught} times`) } })
  test('somebody who never looks round gets caught', () => { let times = 0; for (let seed = 1; seed <= 12; seed++) { const { night } = walk(seed, false, { limit: 420 }); times += night.caught } assert.ok(times > 36, `${times}`) })
  test('letting the flame go out ends badly too', () => { let times = 0; for (let seed = 1; seed <= 12; seed++) { const n = new Night(seed, 5); n.x += 8; for (let t = 0; t < 70; t += DT) n.step(DT, still); times += n.caught } assert.ok(times >= 12, `${times}`) })
  test('standing still in the dark ends badly, and you wake at the last checkpoint', () => { const n = new Night(4, 2); n.x = 125; for (let t = 0; t < 200 && !n.caught; t += DT) n.step(DT, still); assert.equal(n.caught, 1); for (let t = 0; t < 4; t += DT) n.step(DT, still); assert.equal(n.x, STOPS[2].x + 1.7); assert.equal(n.phase, 'walking') })
})

describe('the walk', () => {
  test('goes from torch to flame at the first camp fire, and ends at the hut', () => {
    const { night, log } = walk(7, true), count = (m) => log.filter((l) => l === m).length
    assert.equal(count('reached') , 6); assert.equal(count('flame'), 1); assert.ok(count('dead') >= 1); assert.equal(count('over'), 1); assert.equal(night.x, DOOR); assert.ok(night.time > 240 && night.time < 720, `${night.time} s`); assert.ok(ENDING.over > ENDING.eyes)
  })
  test('can be picked up from any checkpoint, with the right light', () => { STOPS.slice(0, 7).forEach((s, i) => { const n = new Night(7, i); assert.equal(n.carrying, i >= FIRST_FIRE ? 'flame' : 'torch'); if (i) assert.equal(n.x, s.x + 1.7); n.step(DT, still) }) })
  test('stops you while you light either light, and only then', () => { for (const [stop, least, most] of [[1, 0.5, 1.1], [4, 1.5, 2.3]]) { const n = new Night(9, stop), go = { walk: 1, quick: true, press: false }, walk = (s, hands = go) => { let still = 0; for (let t = 0; t < s; t += DT) { n.them.list = []; n.step(DT, hands); if (n.speed < 0.3) still += DT } return still }; walk(1); assert.equal(walk(2), 0); n.step(DT, { ...go, toggle: true }); assert.equal(walk(1.5), 0, 'not for putting it out, or for the dark'); assert.ok(!n.lit); n.step(DT, { ...go, press: true }); const still = walk(4); assert.ok(still > least && still < most, `${still} s`); assert.ok(n.lit && n.speed > 1.6, 'and then carries on') } })
  test('turns smoothly either way, the same way round as the light', () => { for (const heading of [0, 1, -1]) for (const way of [1, -1]) { const s = new Stance(); for (let i = 0; i < 60; i++) s.step(0, heading, false, DT); const from = s.way; let was = s.way, face = s.way + s.look, body = 0, head = 0; for (let i = 0; i < 300; i++) { s.step(way * TAU * Math.min(1, i / 240), heading, false, DT); const now = s.way + s.look; assert.ok(Math.abs(s.way - was) <= 6 * DT + 1e-9 && Math.abs(now - face) < 15 * DT, 'never snaps'); if (!heading) assert.ok((was - s.way) * way >= -1e-9 && (face - now) * way > -0.12, `turns back ${now - face}`); body += Math.abs(s.way - was); head += Math.abs(now - face); was = s.way; face = now } if (heading) assert.ok(body < 0.01 && head < 7.2, `${body} ${head}`); else assert.ok(Math.abs(was - from + way * TAU) < 0.01 && Math.abs(face - from + way * TAU) < 0.01); s.step(way * 1.7, heading, false, DT); for (let j = 0; j < 60; j++) s.step(way * 1.7, heading, false, DT); assert.ok(Math.abs(s.look - s.twist) < 0.01, 'looks where the light points') } })
  test('a flame held out keeps them further off on that side', () => { const light = { x: 0, kind: 'flame', on: true, aim: 0, reach: 5 }; assert.ok(lights(light, [], 6, 0)); assert.ok(!lights(light, [], -4, 0)) })
  test('has steps on to the bridge and into the hut that a child can climb', () => { const over = (at, from, to) => { let up = 0, was = at(from); for (let k = from; Math.abs(k - to) > 0.01; k += Math.sign(to - from) * 0.01) { const y = at(k); assert.ok(Math.abs(y - was) < 0.28, `${y - was} at ${k}`); if (y - was > 0.05) up++; was = y } return up }; assert.equal(over((x) => tread(x), 72, 77), 2); assert.equal(over((x) => tread(x), 82, 77), 2); assert.ok(over((z) => tread(DOOR, z), 0, -2.6) >= 2) })
  test('has trees that pass in front of you all the way, but never where you wake', () => { const front = forest(7).filter((t) => t.z > 1).map((t) => t.x).filter((x) => x > 0 && x < DOOR); for (const s of STOPS) assert.ok(front.every((x) => Math.abs(x - s.x) >= 5), `at ${s.x}`); assert.ok(front.length > 30, `${front.length}`); front.slice(1).forEach((x, i) => assert.ok(x - front[i] < 24, `none from ${front[i]} to ${x}`)) })
  test('has no steps in the path to trip over', () => { for (let x = 0; x < DOOR; x += 0.1) assert.ok(Math.abs(path(x + 0.1) - path(x)) < 0.08, `${x}`); assert.ok(Number.isFinite(ground(0, -45))) })
})

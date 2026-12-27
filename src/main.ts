import './style.css'
import { Haptics } from './Haptics.ts'
import { Input } from './game/Input.ts'
import { Sound } from './game/Sound.ts'
import { View } from './game/View.ts'
import { clamp, ease, smooth } from './sim/Maths.ts'
import { CAUGHT, ENDING, Night } from './sim/Night.ts'
import type { Happening } from './sim/Night.ts'
import { pilot } from './sim/Pilot.ts'
import { DOOR, FENCE, FIRST_FIRE, SIGN, STOPS, SWING } from './sim/World.ts'
import { UI } from './ui/UI.ts'

// iOS home-screen apps under the translucent status bar can lay out one status bar short of the screen, leaving a strip at the
// bottom, and report it inconsistently. A full-screen app is the size of the screen, so when the window is full width, size the
// game from the screen (--app-h) instead of the viewport.
if ((navigator as Navigator & { standalone?: boolean }).standalone) {
  const root = document.documentElement
  root.classList.add('standalone')
  const fit = () => {
    const short = Math.min(screen.width, screen.height), long = Math.max(screen.width, screen.height), w = root.clientWidth
    root.style.setProperty('--app-h', w === short ? `${long}px` : w === long ? `${short}px` : '100%')
  }
  new ResizeObserver(fit).observe(root)
  addEventListener('load', fit)
}
// iPad Safari pinch-zooms the page whatever the viewport tag says.
for (const type of ['gesturestart', 'gesturechange']) addEventListener(type, (e) => e.preventDefault(), { passive: false })

const FEEL = { shudder: [30, 330, 25, 350, 30, 330, 25, 340, 20], cut: [70], click: [18], spark: [14], blown: [90], caught: [60, 140, 60, 420, 60, 140, 60], knock: [40, 300, 40, 300, 40], heart: [35, 150, 25, 700] }

function start() {
  const ui = new UI(), sound = new Sound(), haptics = new Haptics(ui.play), input = new Input(ui.play), query = new URLSearchParams(location.search)
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, kept = load()
  let night = new Night(), clock = 0, last = 0, lit = 0, from: 'title' | 'play' = 'title', bot = query.has('bot')
  const view = new View(ui.canvas, night), taught = new Set<string>(), told = new Set<string>()
  night.torch.press()

  // What's remembered: the last checkpoint and the settings.
  function load() { let saved: { stop?: number; steady?: boolean; sound?: boolean; bright?: number } = {}; try { saved = JSON.parse(localStorage.getItem('flicker') ?? '{}') } catch { /* private, or broken: start afresh */ } return { stop: Number.isInteger(saved.stop) ? clamp(saved.stop!, 0, 6) : 0, steady: saved.steady ?? calm, sound: saved.sound ?? true, bright: clamp(Number(saved.bright) || 1, 0.7, 1.8) } }
  const save = () => { try { localStorage.setItem('flicker', JSON.stringify(kept)) } catch { /* it only matters next time */ } }
  const { option, button } = ui; option.sound.checked = kept.sound; option.steady.checked = kept.steady; option.bright.value = String(kept.bright)
  const change = () => { kept.sound = option.sound.checked; kept.steady = night.steady = option.steady.checked; kept.bright = Number(option.bright.value); sound.mute(!kept.sound); save() }
  for (const o of Object.values(option)) o.addEventListener('input', change)
  night.steady = kept.steady; sound.mute(!kept.sound)

  let lock: WakeLockSentinel | undefined
  const awake = async (on: boolean) => { try { if (on) lock = await navigator.wakeLock?.request('screen'); else { await lock?.release(); lock = undefined } } catch { /* a battery saver said no */ } }
  const title = () => { ui.show('title'); button.carry.hidden = !kept.stop; button.begin.textContent = kept.stop ? 'Start again' : 'Begin' }
  const begin = (stop: number) => { night = new Night(Math.floor(Math.random() * 1e9), stop, night.trunks); night.steady = kept.steady; view.look(night); told.clear(); ui.hint(); ui.walked(night.x) }
  const play = () => { ui.show('play'); input.clear(); sound.start(); sound.hush(false); void awake(true); (document.activeElement as HTMLElement | null)?.blur() }
  const pause = () => { if (ui.state !== 'play') return; from = 'play'; panel() }
  const panel = () => { ui.panel(from === 'play', input.touch); ui.show('panel'); sound.hush(true); haptics.stop(); input.clear(); void awake(false); button.resume.focus() }
  const back = () => { if (from === 'play') play(); else title() }
  /** Straight to somewhere along the path, with the light on. */
  const jump = (x: number) => { begin(Math.max(0, STOPS.findLastIndex((s) => s.x <= x))); night.x = x; if (night.torch.state === 'off') night.torch.press(); view.look(night); lit = 1; play() }
  const card = () => { begin(0); kept.stop = 0; save(); ui.show('card'); sound.start(); sound.hush(false); sound.zip() }

  button.begin.addEventListener('click', card); button.replay.addEventListener('click', card); button.carry.addEventListener('click', () => { begin(kept.stop); play() })
  button.settings.addEventListener('click', () => { from = 'title'; panel() }); button.pause.addEventListener('click', pause); button.resume.addEventListener('click', back); button.again.addEventListener('click', card)
  button['skip-fire'].addEventListener('click', () => jump(STOPS[FIRST_FIRE]!.x + 1.7)); button['skip-end'].addEventListener('click', () => jump(DOOR - 8)); document.getElementById('skip')!.hidden = !import.meta.env.DEV && !query.has('test')
  button.take.addEventListener('click', play); button.light.addEventListener('click', (e) => { input.toggle(); (e.currentTarget as HTMLElement).blur() }); for (const b of Object.values(button)) haptics.button(b)
  document.getElementById('card')!.addEventListener('pointerdown', (e) => (e.currentTarget as HTMLElement).classList.add('hurry')) // for anyone who has read it before
  addEventListener('keydown', (e) => {
    if (e.repeat || e.metaKey || e.ctrlKey) return
    if (e.code === 'Escape' || e.code === 'KeyP') { if (ui.state === 'play') pause(); else if (ui.state === 'panel') back() }
    if (e.code === 'KeyM') { option.sound.checked = !option.sound.checked; change() }
  })
  document.addEventListener('visibilitychange', () => { if (document.hidden) { pause(); sound.hush(true) } else if (ui.state === 'card') sound.hush(false) })

  /** Tells each part of the story once a night. */
  const tell = (id: string, text: string, seconds?: number) => { if (!told.has(id)) { told.add(id); ui.say(text, seconds) } }
  const hear = (what: Happening) => {
    sound.hear(what, night)
    if (what === 'shudder') haptics.play(FEEL.shudder); if (what === 'cut') haptics.play(FEEL.cut); if (what === 'click' || what === 'off' || what === 'doused' || (what === 'lit' && night.carrying === 'torch')) haptics.play(FEEL.click); if (what === 'spark' || what === 'catch') haptics.play(FEEL.spark); if (what === 'blown') haptics.play(FEEL.blown); if (what === 'caught') haptics.play(FEEL.caught); if (what === 'door') haptics.play(FEEL.knock)
    if (what === 'reached') { kept.stop = night.stop; save(); if (night.stop < 4) ui.say(['', 'Somebody else came this way.', 'It’s the same as yours.', 'Whoever it was, they weren’t alone.'][night.stop]!) }
    if (what === 'dead') tell('dead', 'The batteries won’t last forever. They will.', 6)
    if (what === 'flame') tell('flame', 'Something is waiting for your flame to fail.', 6)
    if (what === 'caught') ui.say('Every flicker brings them closer.', 3)
    if (what === 'over') { kept.stop = 0; save(); ui.tally(night.time, night.caught); ui.show('end'); void awake(false); button.replay.focus() }
  }
  /** Shows how to do each thing the first time it's needed, and never again. */
  const teach = () => {
    const { torch, flame, x } = night, tap = input.touch ? 'Tap' : 'Click', space = input.touch ? '' : ', or press Space,', wants: [string, boolean, string, boolean][] = [
      ['switch', torch.state === 'off' && !night.stop && x < 13, `${tap} the torch${space} to switch it on`, torch.state === 'on'],
      ['walk', torch.state === 'on' && !night.stop && x < 9, input.touch ? 'Left thumb to walk. Right thumb to point the torch' : 'A and D to walk, and Shift to go quicker. The mouse points the torch', x > 8.5],
      ['tired', torch.state === 'off' && torch.charge < 0.35, `${tap} it again. The battery’s nearly flat`, torch.state === 'on'],
      ['again', torch.state === 'off' && x > 13, `${tap} the torch${space} to switch it back on`, torch.state === 'on'],
      ['lighter', night.carrying === 'flame' && flame.state === 'out', `${tap} the flame${space} to light it. It takes longer than the torch`, flame.state !== 'out'],
      ['lean', night.carrying === 'flame' && flame.state === 'lit' && x > STOPS[FIRST_FIRE]!.x + 6, `${input.touch ? 'Right thumb' : 'The mouse'} holds the flame out. They keep further back from it`, x > STOPS[FIRST_FIRE]!.x + 13],
      ['wind', night.carrying === 'flame' && night.wind > 0.3 && flame.state !== 'out', 'Stand still, and shelter it from the wind', night.wind < 0.3],
    ]
    if (night.phase !== 'walking') { ui.hint(); return }
    for (const [id, now, text, done] of wants) {
      if (taught.has(id) && !(id === 'lighter' && flame.state === 'out' && night.since > 0 && night.caught)) { if (ui.hinting(text) && done) ui.hint(); continue }
      if (now) { ui.hint(text); taught.add(id); return }
    }
  }
  const story = () => {
    const { x } = night
    if (x > 15 && x < 30) tell('hide', 'They only hide while you can see.')
    if (x > FENCE[0] + 6 && x < FENCE[1]) tell('fence', 'Somebody has been hanging them up.')
    if (x > 202 && x < 215) tell('follow', 'Follow the fires. Fear the gaps between.')
    if (x > SWING - 3 && x < SWING + 4) tell('swing', 'There’s no wind.')
    if (x > SIGN - 2 && x < SIGN + 5) tell('sign', 'Not far. There’s a light on.')
  }

  const frame = (now: number) => {
    requestAnimationFrame(frame); const real = (now - last) / 1000; last = now; if (document.hidden) return
    const dt = clamp(real, 0, 0.05), { state } = ui, live = state === 'play'; clock += dt
    if (state === 'panel' && from === 'play') { view.frame(0, 0, { lit, bright: kept.bright }); return }
    let to = 1
    if (live) {
      const hands = bot ? pilot(night) : input.read(view, night, dt); night.happened.length = 0; night.step(dt, hands); for (const h of [...night.happened]) hear(h)
      teach(); story(); ui.walked(night.x); ui.sticks(input.thumbs); ui.light(night.carrying, night.lit); button.light.hidden = night.phase === 'ending'
      if (night.phase === 'caught') to = night.since < CAUGHT.black ? smooth(CAUGHT.black - 0.15, 0.7, night.since) : smooth(CAUGHT.black + 0.1, CAUGHT.wake + 0.3, night.since)
      if (night.phase === 'ending') to = smooth(ENDING.over - 0.6, ENDING.eyes + 1.4, night.since)
      haptics.loop(night.phase === 'walking' && night.nearest < 4.5 ? FEEL.heart : undefined)
    } else if (state !== 'end') {
      night.happened.length = 0; night.step(dt, { walk: 0, quick: false, press: false, aim: calm ? -0.45 : -0.5 + 0.62 * Math.sin(clock * 0.3) }); to = state === 'card' ? 0.35 : 0.85
    } else to = 0
    lit = night.phase === 'caught' ? to : ease(lit, to, state === 'end' ? 8 : 1.8, dt); sound.air(night, clock); ui.frame()
    view.frame(dt, real, { still: !live, lit, bright: kept.bright })
  }

  // For testing and for taking pictures: ?x=200 starts there, ?card opens the card, ?bot walks by itself, and ?test adds the skip buttons to a build.
  if (query.has('x')) jump(clamp(Number(query.get('x')) || 0, 5.4, 378)); else if (query.has('card')) card(); else title()
  const skip = (seconds: number, careful = true) => { for (let t = 0; t < seconds && night.phase !== 'over'; t += 1 / 30) { night.happened.length = 0; night.step(1 / 30, pilot(night, careful)); for (const h of [...night.happened]) hear(h) } }
  Object.assign(window, { flicker: { get night() { return night }, view, ui, input, skip, bot(on: boolean) { bot = on } } })
  requestAnimationFrame((now) => { last = now; frame(now); document.getElementById('splash')!.classList.add('done') })
}

try { start() } catch (error) {
  console.error(error); const splash = document.getElementById('splash')!; splash.querySelector('progress')?.remove()
  const p = document.createElement('p'); p.textContent = 'Flicker needs WebGL 2, and couldn’t start it here. Try another browser, or turn on hardware acceleration.'; p.style.cssText = 'position:absolute;top:calc(50% + min(78vw,460px,90vh)*0.2);max-width:26em;padding:0 24px'; splash.append(p)
}

// Offline: sw.js (emitted by the build) precaches the whole game. Needs https or localhost.
if (import.meta.env.PROD && 'serviceWorker' in navigator) navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`)

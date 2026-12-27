import type { Hands, Night } from './Night.ts'

/** Plays by itself, for tests and `?bot`. A careless one points ahead, never looks round and walks through the wind. */
export function pilot(night: Night, careful = true): Hands {
  const { them, x, stop, torch, flame } = night, out = night.level < 0.3, press = out && Math.floor(night.time * 4) !== Math.floor((night.time - 1 / 30) * 4)
  if (!careful) return { walk: 1, quick: false, aim: -0.2, press }
  if (night.carrying === 'torch') {
    const near = them.list.filter((t) => t.out > 0.2 && Math.hypot(t.x - x, t.z) < 13).sort((a, b) => Math.hypot(a.x - x, a.z) - Math.hypot(b.x - x, b.z))[0]
    return { walk: 1, quick: torch.state === 'dead' || (stop === 3 && x > 178), aim: near ? Math.atan2(near.z, near.x - x) : -0.25, press }
  }
  const still = night.wind > 0.35 || flame.state === 'out' || flame.state === 'catching'
  return { walk: still ? 0 : 1, quick: false, press }
}

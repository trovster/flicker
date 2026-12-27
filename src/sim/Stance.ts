import { TAU, clamp, turn } from './Maths.ts'

/** As far as anybody looks round before their feet follow: a little over a quarter turn, so that they don't dither at one. */
const NECK = Math.PI / 2 + 0.2

/** Which way you stand and which way you look. Angles run on past a full turn, so that the feet always go round the same way as the eyes and never spin back the long way. 0 is on along the path, and a quarter turn is into the trees. */
export class Stance {
  /** Which way the feet point. */
  way = 0
  /** Which way the head is turned, from there. */
  look = 0
  /** Which way the light points, from there. */
  twist = 0
  /** The way the feet are going: some number of half turns. */
  private to = 0
  private gaze = 0
  /** `heading` is 1 or -1 when walking, and 0 when standing. `through` is on the way in at a door in the trees' direction. */
  step(aim: number, heading: number, through: boolean, dt: number) {
    this.gaze += turn(this.gaze, -aim); const over = this.gaze - this.to
    if (heading) {
      if ((Math.round(this.to / Math.PI) % 2 !== 0) !== heading < 0) this.to += over < 0 ? -Math.PI : Math.PI
      else if (Math.abs(over) > Math.PI + 0.6) this.gaze -= Math.sign(over) * TAU // over the other shoulder, but not until it's well past
    } else if (Math.abs(over) > NECK) this.to = Math.round(this.gaze / Math.PI) * Math.PI
    const left = through ? turn(this.way, Math.PI / 2) : this.to - this.way; this.way += clamp(left * (1 - Math.exp(-9 * dt)), -6 * dt, 6 * dt)
    this.twist = through && Math.sin(this.way) > 0.93 ? 0 : this.gaze - this.way; this.look += clamp(clamp(this.twist, -NECK, NECK) - this.look, -8 * dt, 8 * dt)
  }
}

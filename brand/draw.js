// What the pictures share: the flame, the eyes and the lettering, as SVG.
const FLAME = 'M0 0C-25 0-35-18-31-37C-28-52-13-60-11-77C-10-86-13-94-9-101C6-93 15-79 14-65C19-69 21-75 20-81C31-68 36-49 33-32C30-12 21 0 0 0Z'

/** Everything the shapes refer to. Put it once in each <svg>. */
const DEFS = `
  <radialGradient id="flame" cx="0.5" cy="0.78" r="0.8"><stop offset="0" stop-color="#fffbe6"/><stop offset="0.28" stop-color="#ffe08a"/><stop offset="0.62" stop-color="#ff9d2e"/><stop offset="1" stop-color="#d9480f"/></radialGradient>
  <radialGradient id="glow"><stop offset="0" stop-color="#ffab45" stop-opacity="0.55"/><stop offset="0.35" stop-color="#ff8420" stop-opacity="0.2"/><stop offset="1" stop-color="#ff7a1a" stop-opacity="0"/></radialGradient>
  <radialGradient id="eye"><stop offset="0" stop-color="#fffff0"/><stop offset="0.6" stop-color="#eaf5a6"/><stop offset="1" stop-color="#b9d25a"/></radialGradient>
  <radialGradient id="stare"><stop offset="0" stop-color="#d9f08a" stop-opacity="0.4"/><stop offset="1" stop-color="#d9f08a" stop-opacity="0"/></radialGradient>`

/** A flame standing on (x, y), h tall. */
const flame = (x, y, h) => `<path d="${FLAME}" fill="url(#flame)" transform="translate(${x} ${y}) scale(${h / 100})"/>`

/** A pair of eyes with their middle at (x, y). Each is w wide, and they slant down towards each other. */
const eyes = (x, y, w, gap = 0.9, glow = 1) => [-1, 1].map((side) => `<g transform="translate(${x + side * w * (0.5 + gap / 2)} ${y}) rotate(${side * -16}) scale(${w / 20})">
  ${glow ? '<circle r="20" fill="url(#stare)"/>' : ''}<path d="M-10 0C-5-6.5 5-6.5 10 0C5 5.5-5 5.5-10 0Z" fill="url(#eye)"/></g>`).join('')

/** The logo, 1200 × 640. The i's flame is the only light, so the word gets darker the further it is from it. */
const logo = () => `
  <defs>${DEFS}
    <radialGradient id="lit" gradientUnits="userSpaceOnUse" cx="443" cy="195" r="760"><stop offset="0" stop-color="#fff8e0"/><stop offset="0.2" stop-color="#ffe2a0"/><stop offset="0.42" stop-color="#f7a640"/><stop offset="0.66" stop-color="#b3541c"/><stop offset="0.86" stop-color="#6b4636"/><stop offset="1" stop-color="#56606a"/></radialGradient>
  </defs>
  <circle cx="443" cy="195" r="190" fill="url(#glow)"/>
  <g font-family="'IM Fell Double Pica'" text-anchor="middle">
    <text id="word" x="600" y="490" font-size="400" fill="url(#lit)" stroke="url(#lit)" stroke-width="7" stroke-linejoin="round" style="font-variant-ligatures:none">Flıcker</text>
    <text x="600" y="600" font-size="66" font-style="italic" fill="#f3dcae" letter-spacing="1.5">Keep it lit. Keep moving.</text>
  </g>
  ${flame(443, 268, 160)}
  ${eyes(985, 232, 40)}`

/** Marks the page as ready for its picture once the lettering has loaded. */
const ready = () => Promise.all(['', 'italic '].map((s) => document.fonts.load(`${s}40px "IM Fell Double Pica"`, 'Flıcker'))).then(() => { document.body.className = 'ready' })

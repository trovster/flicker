// What the pictures share: the flame and the lettering, as SVG.
const FLAME = 'M0 0C-25 0-35-18-31-37C-28-52-13-60-11-77C-10-86-13-94-9-101C6-93 15-79 14-65C19-69 21-75 20-81C31-68 36-49 33-32C30-12 21 0 0 0Z'
/** Thin bars, wide apart. The i is a match. */
const BARS = { F: 'M0 0V100M0 0H50M0 47H40', L: 'M0 0V100H48', C: 'M68 16A44 50 0 1 0 68 84', K: 'M0 0V100M56 0L2 58M18 42L58 100', E: 'M50 0H0V100H50M0 48H42', R: 'M0 100V0H26A27 27 0 0 1 26 54H0M28 54L56 100' }
const WORD = [['F', 0], ['L', 118], ['C', 300], ['K', 446], ['E', 572], ['R', 694]].map(([letter, x]) => `<path d="${BARS[letter]}" transform="translate(${x} 0)"/>`).join('') + '<path d="M222 26V100"/>'

/** Everything the shapes refer to. Put it once in each <svg>. */
const DEFS = `
  <radialGradient id="flame" cx="0.5" cy="0.78" r="0.8"><stop offset="0" stop-color="#fffbe6"/><stop offset="0.28" stop-color="#ffe08a"/><stop offset="0.62" stop-color="#ff9d2e"/><stop offset="1" stop-color="#d9480f"/></radialGradient>
  <radialGradient id="glow"><stop offset="0" stop-color="#ffb25a" stop-opacity="0.5"/><stop offset="0.4" stop-color="#ffffff" stop-opacity="0.1"/><stop offset="1" stop-color="#ffffff" stop-opacity="0"/></radialGradient>
  <filter id="haze" x="-20%" y="-60%" width="140%" height="220%"><feGaussianBlur stdDeviation="9"/></filter><filter id="soft" x="-5%" y="-20%" width="110%" height="140%"><feGaussianBlur stdDeviation="0.6"/></filter>`

/** A flame standing on (x, y), h tall. */
const flame = (x, y, h) => `<path d="${FLAME}" fill="url(#flame)" transform="translate(${x} ${y}) scale(${h / 100})"/>`

/** The logo, 1200 × 640: thin, white and a little out of focus. The word is centred, because the splash and the launch images centre the picture. */
const logo = () => `<defs>${DEFS}</defs>
  <g transform="translate(43.75 226) scale(1.483)"><circle cx="222" cy="-10" r="98" fill="url(#glow)"/>
    <g fill="none" stroke="#fff"><g filter="url(#haze)" opacity="0.7" stroke-width="7">${WORD}</g><g filter="url(#soft)" stroke="#f4f4f2" stroke-width="6.5">${WORD}</g></g>${flame(222, 20, 70)}</g>
  <text x="600" y="468" font-family="Jost" font-weight="300" font-size="45" letter-spacing="7" fill="#dfe7ea" text-anchor="middle">Keep it lit. Keep moving.</text>`

/** Marks the page as ready for its picture once the lettering has loaded. */
const ready = () => document.fonts.load('300 40px Jost', 'Keep').then(() => { document.body.className = 'ready' })

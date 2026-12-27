# Artwork

Everything here is generated. You need ImageMagick, and Playwright's headless Chromium or Chrome with a graphics card.

```sh
npm run artwork    # the logo, icons, scene and social card
npm run startup    # launch images, which need Pillow
```

- **`brand/draw.js`** has what the pictures share: the flame, the eyes and the lettering.
- **The logo** (`public/assets/ui/logo.webp`) comes from `brand/logo.html`. The flame on the i is its only light, so the word fades towards the r, where something is watching. It's made for dark backgrounds.
- **Icons** (`public/assets/ui/`) come from `brand/icon.html`. They are square and full-bleed, because iOS and Android cut their own corners. At 32 px the eyes are dots, or they wouldn't show.
- **The scene** (`brand/scene.html`) is a forest in one shader, traced ray by ray, until the game can pose for its own picture. It's far too slow to play. `brand/artwork.webp` is the scene alone, for games.trovster.com, and the social card (`public/assets/img/og-image.jpg`) has the logo over it. Open the page with `?scale=0.5` for a quick look.
- **Launch images** (`public/assets/startup/`) aren't committed: the workflow makes them before each build. The matching `<link>` tags are in `index.html`, so add new devices to both.

The page background, `#splash`, the launch images, the manifest and `theme-color` all use #07090b, and the logo is the same size in each. If you change one, change them all.

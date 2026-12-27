# Artwork

Everything here is generated. You need ImageMagick, and Playwright's headless Chromium or Chrome with a graphics card.

```sh
npm run artwork                      # the logo, icons, scene and social card
node scripts/artwork.mjs icons logo  # only some of them
npm run startup                      # launch images, which need Pillow
```

- **`brand/draw.js`** has what the pictures share: the flame and the lettering, which is drawn as lines and isn't a font.
- **The logo** (`public/assets/ui/logo.webp`) comes from `brand/logo.html`: thin, white and slightly out of focus, with a lit match for the i. It's made for dark backgrounds.
- **Icons** (`public/assets/ui/`) come from `brand/icon.html`: the flame, with one of the dark shapes from the game standing inside it. They are square and full-bleed, because iOS and Android cut their own corners.
- **The scene** is the game itself. The script starts it, puts everything in its place (`POSE`) and takes a picture. `brand/artwork.webp` is the scene alone, for games.trovster.com, and the social card (`public/assets/img/og-image.jpg`) has the logo over it.
- **Launch images** (`public/assets/startup/`) aren't committed: the workflow makes them before each build. The matching `<link>` tags are in `index.html`, so add new devices to both.

The page background, `#splash`, the launch images, the manifest and `theme-color` all use #07090b, and the logo is the same size in each. If you change one, change them all.

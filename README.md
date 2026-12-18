# Bombelle: nine perfumed bath bombs

Interactive WebGL landing page for a single product: a box of nine bath bombs. A pile of bombs reacts to the cursor, pours into bath foam on scroll, then each scent is shown one by one and packed into the box, ending with an order form.

The bombs, the foam and the box are real-time 3D (three.js). The foam is fully procedural: soft blobs on springs melt into one surface carrying tens of thousands of bubbles, with no images or video.

## Live site

`docs/` is the built site (relative paths). **GitHub Pages:** Settings → Pages → Deploy from a branch → `main` / `/docs`.

## Develop

```bash
npm install
npm run dev     # http://localhost:5200
npm run docs    # rebuilds docs/
npm run standalone   # Bombelle.html: the whole site in one file, opens with a double click
```

## Structure

| Path | What it is |
|---|---|
| `src/main.js` | Scene, scroll timeline, scent carousel, order form and popup |
| `src/bombs.js`, `src/physics.js` | Bomb geometry and material, physics of the hero pile |
| `src/bake.js` | Works out the powder skin of every bomb once, behind the loader |
| `src/softshadow.js` | Shadows that soften with distance |
| `src/planes.js` | Blurred bombs behind and in front of the hero pile |
| `src/logo.js` | Maker mark |
| `src/foam.js` | Particle foam, splashes, soap bubbles |
| `src/box.js`, `src/wall.js` | Gift box, soft shadows on the wall |
| `src/scents.js` | Names, copy, colours and price |
| `public/` | Baked textures |
| `gen/` | Texture baking (`textures.py`, needs the raw images, which are not in this repository) test screenshots (`shots.mjs`), one-file build (`standalone.mjs`) |
| `docs/` | Built site for GitHub Pages |

## Note

This is a concept. The Vauclair and Bombelle brands, the product, price and contact details are fictional, and the order form does not send anything.

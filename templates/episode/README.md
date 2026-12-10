# __TITLE__, explained (HyperFrames)

1920×1080 explainer. Burned-in captions, no voiceover yet.

## Preview
    npm run preview -- episodes/__SLUG__     # from the repo root
    npx hyperframes preview                  # or from this folder

## Files
- `index.html` — root composition: 3D canvas, chapter kickers, registry blocks, master GSAP timeline.
- `assets/world.js` — the three.js world. Every frame is a pure function of time; chapter times + camera keys at the top.
- `compositions/captions.html` — caption lines + timings (`LINES`).
- `shared/` — symlink to the repo's shared code (three.js kit, captions, styles, registry blocks). Edit it at the repo root.

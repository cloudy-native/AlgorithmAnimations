# Diffie-Hellman, explained (HyperFrames)

1920×1080 explainer. Burned-in captions, no voiceover yet.

## Preview
    npm run preview -- episodes/diffie-hellman     # from the repo root
    npm run dev                              # or from this folder

## Files
- `index.html` — root composition: 3D canvas, chapter kickers, registry blocks, master GSAP timeline.
- `assets/world.js` — the three.js world. Every frame is a pure function of time; chapter times + camera keys at the top.
- `compositions/captions.html` — caption lines + timings (`LINES`).
- `shared/` — the repo's shared code (three.js kit, captions, styles, registry blocks). shared/ is a gitignored copy of the repo-root shared/, refreshed by `npm run sync` (HyperFrames refuses ../ paths and won't serve symlinks). Edit only the root copy; run `npm run sync:watch` while previewing if you edit shared/.

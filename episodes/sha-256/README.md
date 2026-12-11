# SHA-256, explained (HyperFrames)

1920×1080 explainer, 113.5 s. Burned-in captions, no voiceover yet.
Worked example: SHA-256("abc"), every value computed live by `assets/sha.js` and self-checked against FIPS 180-4 vectors.

## Preview
    npm run preview -- episodes/sha-256     # from the repo root
    npm run dev                              # or from this folder

## Chapters
0 intro · 9 title · 14 padding · 25 message schedule · 38 working variables a–h · 46 round 1 (Σ1, Ch, Maj, Σ0, K+W, shift) · 81 rounds 2–64 · 93 feed-forward + hash · 100 avalanche (abc vs abb) · 105.4 Merkle tree · 110.6 finale

## Files
- `index.html` — root composition: 3D canvas, chapter kickers, bit panels, registry blocks, master GSAP timeline.
- `assets/sha.js` — SHA-256 reference engine (FIPS 180-4) with full round trace; constants derived from prime roots.
- `assets/world.js` — the three.js world. Every frame is a pure function of time; chapter times + camera keys at the top.
- `compositions/captions.html` — caption lines + timings (`LINES`).
- `shared/` — gitignored copy of the repo-root `shared/`, refreshed by `npm run sync`. Edit only the root copy.

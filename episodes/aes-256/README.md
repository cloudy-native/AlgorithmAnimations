# AES-256, explained (HyperFrames)

113.5 s, 1920×1080 explainer. Burned-in captions, no voiceover yet.

## Preview
    npm run preview -- episodes/aes-256   # from the repo root
    npm run dev                           # or from this folder

## Files
- `index.html` — root composition: 3D canvas, chapter overlays, registry blocks, master GSAP timeline.
- `assets/world.js` — the three.js world (network, state cubes, round-key ring, S-box, ShiftRows, MixColumns, avalanche). Every frame is a pure function of time; chapter times + camera keys at the top.
- `assets/aes.js` — real AES-256 (key expansion, all 14 rounds). Self-checks against FIPS-197 C.3. Plaintext "Attack at dawn!!", key 00..1F.
- `compositions/captions.html` — caption lines + timings (`LINES`). Retime these to a voiceover later.
- `shared/` — the repo's shared code: three.js kit, caption/overlay helpers, base styles, registry blocks (headline-slam, state-chip-rail, scramble-reveal). shared/ is a gitignored copy of the repo-root shared/, refreshed by `npm run sync` (HyperFrames refuses ../ paths and won't serve symlinks). Edit only the root copy; run `npm run sync:watch` while previewing if you edit shared/.

## Add narration later
Drop the voiceover into `assets/`, add an `<audio id="vo" ...>` clip in `index.html`, then retime `LINES` (and chapter times in `world.js` / `index.html` if pacing changes).

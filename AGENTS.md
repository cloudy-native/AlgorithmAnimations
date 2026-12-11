# Algorithm Animations — repo rules

- One HyperFrames project per episode in `episodes/<slug>/`. Each episode's own CLAUDE.md has the HyperFrames contract; read it before editing compositions.
- Shared code is in `shared/` at the root; each episode's shared/ is a gitignored copy of the repo-root shared/, refreshed by `npm run sync` (HyperFrames refuses ../ paths and won't serve symlinks). Edit only the root copy; run `npm run sync:watch` while previewing if you edit shared/. Never write `../` asset paths.
- Prefer adding reusable 3D helpers to `shared/js/three-kit.js` and overlay/caption helpers to `shared/js/hf-kit.js` over copying code between episodes. After changing `shared/`, run `npm run check -- episodes/<slug>` for every episode.
- New episode: `npm run new -- <slug> "<Title>"`.
- Preview in the browser; do not render MP4 unless asked. Captions are burned in; keep timings in each episode's `compositions/captions.html` LINES.
- Deterministic only: no Date.now(), no Math.random() (use `mulberry32(seed)`).

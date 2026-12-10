# Algorithm Animations — repo rules

- One HyperFrames project per episode in `episodes/<slug>/`. Each episode's own CLAUDE.md has the HyperFrames contract; read it before editing compositions.
- Shared code is in `shared/` at the root, reached from episodes via the `episodes/<slug>/shared` symlink. Never write `../` asset paths (HyperFrames rejects them).
- Prefer adding reusable 3D helpers to `shared/js/three-kit.js` and overlay/caption helpers to `shared/js/hf-kit.js` over copying code between episodes. After changing `shared/`, run `npm run check -- episodes/<slug>` for every episode.
- New episode: `npm run new -- <slug> "<Title>"`.
- Preview in the browser; do not render MP4 unless asked. Captions are burned in; keep timings in each episode's `compositions/captions.html` LINES.
- Deterministic only: no Date.now(), no Math.random() (use `mulberry32(seed)`).

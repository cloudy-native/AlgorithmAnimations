# Algorithm Animations

3D explainer videos of algorithms, built with [HyperFrames](https://hyperframes.heygen.com) (HTML + GSAP + three.js). One folder per episode; shared code at the root.

## Commands (from the repo root)

    npm run preview -- episodes/aes-256        # open Studio in the browser
    npm run check -- episodes/aes-256          # lint + runtime + layout + contrast
    npm run snapshot -- episodes/aes-256 --at 10,40,90   # PNG stills
    npm run new -- dijkstra "Dijkstra's shortest path"  # scaffold a new episode
    npm run sync                               # copy shared/ into every episode
    npm run sync:watch                         # keep copying while you edit shared/

Or `cd episodes/<slug>` and use `npm run dev` / `npm run check` there. No MP4 renders unless asked.

## Layout

    episodes/
      aes-256/                 one HyperFrames project per episode
        index.html             root composition + master timeline
        assets/world.js        the episode's three.js world
        compositions/captions.html   caption LINES (retime to voiceover later)
        shared/                gitignored copy of the root shared/ (see below)
    shared/
      lib/                     vendored gsap + three.js
      js/three-kit.js          stage, lights, starfield, floor grid, glass cubes, text sprites, camera rig, easing, seek wiring
      js/hf-kit.js             GSAP helpers: blur in/out, chapter kickers, finale, burned-in captions
      css/base.css             tokens, kicker/panel/finale styles, vignette + grain
      components/              registry blocks (headline-slam, scramble-reveal, state-chip-rail)
    templates/episode/         what `npm run new` copies
    scripts/new-episode.mjs
    scripts/sync-shared.mjs

## Why a copy of shared/

HyperFrames treats each episode folder as the project root. Each episode's shared/ is a gitignored copy of the repo-root shared/, refreshed by `npm run sync` (HyperFrames refuses ../ paths and won't serve symlinks). Edit only the root copy; run `npm run sync:watch` while previewing if you edit shared/.
Episodes reference shared files as `shared/...` (from `assets/world.js`: `../shared/js/three-kit.js`).
`npm run new`, `preview`, `check` and `snapshot` run the sync first.

Changing anything in `shared/` changes every episode: re-run `check` on each afterwards.

## Voiceover

Narration uses the same Fish Audio clone as git-explainers (voice.json; key FISH_API_KEY in `.env`, a symlink to AlphaReversi-Explainer/.env, gitignored, never opened).

```bash
python3 -I scripts/narrate.py episodes/<slug>
```

It voices the caption LINES (spoken overrides in `episodes/<slug>/narration.json`), writes `assets/narration/vo.wav` + `timing.js`, and stretches scenes where the voice needs room. Compositions stay authored in design seconds: `HFKit.voiced`, `HFKit.toDesign` and three-kit's seek map film time to design time; index.html clip times are rewritten (design values kept in `data-design-*`). Takes are cached, so re-running after a timing edit costs nothing; changing a line's words re-voices only that take.

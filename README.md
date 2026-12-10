# Algorithm Animations

3D explainer videos of algorithms, built with [HyperFrames](https://hyperframes.heygen.com) (HTML + GSAP + three.js). One folder per episode; shared code at the root.

## Commands (from the repo root)

    npm run preview -- episodes/aes-256        # open Studio in the browser
    npm run check -- episodes/aes-256          # lint + runtime + layout + contrast
    npm run snapshot -- episodes/aes-256 --at 10,40,90   # PNG stills
    npm run new -- dijkstra "Dijkstra's shortest path"  # scaffold a new episode

Or `cd episodes/<slug>` and use `npm run dev` / `npm run check` there. No MP4 renders unless asked.

## Layout

    episodes/
      aes-256/                 one HyperFrames project per episode
        index.html             root composition + master timeline
        assets/world.js        the episode's three.js world
        compositions/captions.html   caption LINES (retime to voiceover later)
        shared -> ../../shared symlink (see below)
    shared/
      lib/                     vendored gsap + three.js
      js/three-kit.js          stage, lights, starfield, floor grid, glass cubes, text sprites, camera rig, easing, seek wiring
      js/hf-kit.js             GSAP helpers: blur in/out, chapter kickers, finale, burned-in captions
      css/base.css             tokens, kicker/panel/finale styles, vignette + grain
      components/              registry blocks (headline-slam, scramble-reveal, state-chip-rail)
    templates/episode/         what `npm run new` copies
    scripts/new-episode.mjs

## Why the symlink

HyperFrames treats each episode folder as the project root and refuses `../` asset paths. Each episode
therefore has `shared -> ../../shared`, and references shared files as `shared/...`
(from `assets/world.js`: `../shared/js/three-kit.js`). `npm run new` creates the link.

Changing anything in `shared/` changes every episode: re-run `check` on each afterwards.

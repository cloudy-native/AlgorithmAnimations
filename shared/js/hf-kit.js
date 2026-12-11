// Shared GSAP overlay + caption helpers for every episode (classic script, sets window.HFKit).
// Load after gsap:  <script src="shared/lib/gsap.min.js"></script><script src="shared/js/hf-kit.js"></script>
(function () {
  if (window.HFKit) return;

  // Blur-in / blur-out tweens on a timeline.
  const blurIn = (tl, sel, at, d = 0.5) =>
    tl.fromTo(sel, { opacity: 0, filter: "blur(10px)" }, { opacity: 1, filter: "blur(0px)", duration: d, ease: "expo.out" }, at);
  const blurOut = (tl, sel, at, d = 0.22) => tl.to(sel, { opacity: 0, filter: "blur(6px)", duration: d, ease: "power2.in" }, at);

  // Every .kicker clip: lines arrive staggered at data-start, leave together 0.3 s before its end.
  function kickers(tl, selector = ".kicker") {
    document.querySelectorAll(selector).forEach((k) => {
      // design seconds (the main timeline is in design time; data-start may be voice-retimed film time)
      const s = parseFloat(k.dataset.designStart ?? k.dataset.start), d = parseFloat(k.dataset.designDuration ?? k.dataset.duration);
      [...k.children].forEach((c, i) => blurIn(tl, c, s + 0.05 + i * 0.09, 0.45));
      [...k.children].forEach((c) => blurOut(tl, c, s + d - 0.3));
    });
  }

  // Finale: each .w word blurs in, 0.25 s apart, then .l2.
  function finale(tl, at, selector = ".finale") {
    const words = document.querySelectorAll(selector + " .w");
    words.forEach((w, i) =>
      tl.fromTo(w, { opacity: 0, filter: "blur(10px)" }, { opacity: 1, filter: "blur(0px)", duration: 0.35, ease: "expo.out" }, at + 0.1 + i * 0.25));
    blurIn(tl, selector + " .l2", at + 0.7);
  }

  // Burned-in captions. lines: [[start, end, "text with *accent* words"], ...].
  // Builds into `host` and registers window.__timelines[id]. Retime lines to a voiceover later.
  // ── Voiceover timing (window.__VO from assets/narration/timing.js, written by scripts/narrate.py).
  // Episodes are authored in design seconds; the voice stretches segments, so film time maps to design time piecewise-linearly.
  function toDesign(t) {
    const V = window.__VO;
    if (!V) return t;
    const k = V.knots; // [[film, design], ...]
    if (t <= k[0][0]) return t;
    for (let i = 1; i < k.length; i++) {
      if (t <= k[i][0]) {
        const [f0, d0] = k[i - 1], [f1, d1] = k[i];
        return f1 > f0 ? d0 + ((d1 - d0) * (t - f0)) / (f1 - f0) : d1;
      }
    }
    const l = k[k.length - 1];
    return l[1] + (t - l[0]);
  }
  // Wrap a design-time timeline so it plays in film time: one linear-in-film tween of its playhead, eased by the voice map.
  function voiced(tl) {
    const V = window.__VO;
    if (!V) return tl;
    const D = tl.duration(), F = V.duration;
    const outer = gsap.timeline({ paused: true });
    outer.fromTo(tl, { time: 0 }, { time: D, duration: F, ease: (p) => Math.min(D, toDesign(p * F)) / D, immediateRender: false, lazy: false, overwrite: false });
    return outer;
  }

  function captions({ lines, duration, host = document.getElementById("captions-root"), id = "captions", ink = "#f1f5ff", accent = "#67e8f9" }) {
    const tl = gsap.timeline({ paused: true });
    const V = window.__VO;
    if (V && V.lines && V.lines.length === lines.length) {
      lines = lines.map(([, , text], n) => [V.lines[n][0], V.lines[n][1], text]);
      duration = V.duration;
    }
    lines.forEach(([s, e, text], n) => {
      const g = document.createElement("div");
      g.className = "cap"; g.id = "cap-" + n;
      const box = document.createElement("span"); box.className = "box";
      const toks = text.split(" ");
      toks.forEach((tok, i) => {
        const w = document.createElement("span");
        w.className = "w";
        w.textContent = tok.replace(/\*/g, "");
        box.appendChild(w);
        if (i < toks.length - 1) box.appendChild(document.createTextNode(" "));
      });
      g.appendChild(box); host.appendChild(g);
      // *accent spans* may cover several words: mark words between an opening and closing star
      let open = false;
      toks.forEach((tok, i) => {
        const w = box.querySelectorAll(".w")[i];
        if (tok.startsWith("*")) open = true;
        if (open) w.classList.add("em");
        if (tok.replace(/[.,:!?]$/, "").endsWith("*")) open = false;
      });
      tl.set(g, { opacity: 1, visibility: "visible" }, s);
      tl.fromTo(box, { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.25, ease: "expo.out" }, s);
      tl.fromTo(box.querySelectorAll(".w"), { filter: "blur(6px)", color: "rgba(241,245,255,0.35)" },
        { filter: "blur(0px)", color: (i, el) => (el.classList.contains("em") ? accent : ink), duration: 0.16, stagger: 0.06, ease: "power2.out" }, s);
      tl.to(box, { opacity: 0, duration: 0.14, ease: "power2.in" }, e - 0.14);
      tl.set(g, { opacity: 0, visibility: "hidden" }, e);
    });
    host.querySelectorAll(".cap").forEach((g) => gsap.set(g, { opacity: 0, visibility: "hidden" }));
    tl.set({}, {}, duration);
    window.__timelines = window.__timelines || {};
    window.__timelines[id] = tl;
    return tl;
  }

  window.HFKit = { blurIn, blurOut, kickers, finale, captions, toDesign, voiced };
})();

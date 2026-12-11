// Elliptic Curves explainer: the 3D world.
// One persistent three.js scene; every frame is a pure function of film time t (seconds).
// Driven by the HyperFrames "hf-seek" event via startWorld(). Values come from window.EC (assets/ec.js).
import {
  THREE, MONO, SANS, prog, lerp, eio, eout, expo, win, V, mulberry32,
  createStage, addStarfield, addFloorGrid, textSprite, cameraRig, startWorld,
} from "../shared/js/three-kit.js";

const EC = window.EC;
const TOY = EC.TOY, R = EC.real;
const num = (b) => Number(b);

// ───────────────────────── timing (seconds) ─────────────────────────
// Change a chapter's times here and in index.html / compositions/captions.html together.
export const T = {
  intro: 0, title: 9.2, curve: 14, add: 25, dbl: 37, field: 44, mul: 57.5, trap: 69, ecdh: 80, sig: 96, outro: 110.6, end: 113.5,
};
export const HOP0 = 61.2, HOP_DUR = 0.85;   // scalar multiplication: hop i starts at HOP0 + i*HOP_DUR, lands 0.6 s later
export const WALK0 = 72.6, WALK_DT = 0.056;  // brute-force walk: k·G reached at WALK0 + (k-1)*WALK_DT

const rand = mulberry32(0xec25519);
const { renderer, scene, camera } = createStage({ fog: 0.018 });
const stars = addStarfield(scene, rand);
addFloorGrid(scene, { y: -9 });

// ───────────────────────── coordinates ─────────────────────────
// Real curve (chapters 1–3): x ∈ [XMIN, XMAX]. The map is affine, so lines stay lines and tangents stay tangent.
const XMIN = -3, XMAX = 3.9;
const RX = (x) => (x - 1.0) * 1.55, RY = (y) => y * 0.48;
const RV = (p, z = 0) => V(RX(p[0]), RY(p[1]), z);
// Toy curve board (chapters 4–8): F_67 × F_67
const BS = 7.4 / 66, BOARD_Y = 0.35;
const TX = (x) => (num(x) - 33) * BS, TY = (y) => (num(y) - 33) * BS + BOARD_Y;
const TV = (P, z = 0) => V(TX(P.x), TY(P.y), z);

// ───────────────────────── small builders ─────────────────────────
function haloTexture() {
  const cv = document.createElement("canvas"); cv.width = cv.height = 128;
  const ctx = cv.getContext("2d");
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(0.25, "rgba(255,255,255,0.55)"); g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; return tex;
}
const HALO = haloTexture();
const sphereGeo = new THREE.SphereGeometry(1, 20, 14);

// A glowing point: solid core + additive halo.
function marker(color, r = 0.13, halo = 5) {
  const g = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color, transparent: true, toneMapped: false });
  const core = new THREE.Mesh(sphereGeo, mat); core.scale.setScalar(r); g.add(core);
  const hm = new THREE.SpriteMaterial({ map: HALO, color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false });
  const h = new THREE.Sprite(hm); h.scale.setScalar(r * halo); g.add(h);
  scene.add(g);
  const m = { g, mat, hm };
  m.set = (o, s = 1, col = null) => {
    g.visible = o > 0.003; mat.opacity = Math.min(1, o); hm.opacity = 0.75 * Math.min(1, o);
    g.scale.setScalar(Math.max(0.001, s));
    if (col !== null) { mat.color.set(col); hm.color.set(col); }
  };
  m.set(0);
  return m;
}
// Re-colour / enlarge an already-set marker this frame (the stronger call wins).
function emph(d, o, col, s = 1.35) {
  if (!d || o <= 0.003) return;
  d.mat.color.set(col); d.hm.color.set(col);
  d.mat.opacity = Math.max(d.mat.opacity, Math.min(1, o)); d.hm.opacity = Math.max(d.hm.opacity, 0.85 * Math.min(1, o));
  d.g.scale.setScalar(Math.max(d.g.scale.x, s)); d.g.visible = true;
}
// A flat thick segment in the XY plane (the camera mostly faces it). Grows from a to b with p.
function bar(color, w = 0.05, opacity = 1, additive = false) {
  const geo = new THREE.PlaneGeometry(1, 1); geo.translate(0.5, 0, 0);
  const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending });
  const m = new THREE.Mesh(geo, mat); m.renderOrder = 3; scene.add(m);
  return {
    set(a, b, p, o) {
      const dx = b.x - a.x, dy = b.y - a.y, Ln = Math.hypot(dx, dy);
      m.position.set(a.x, a.y, a.z); m.rotation.z = Math.atan2(dy, dx);
      m.scale.set(Math.max(0.0001, Ln * p), w, 1);
      mat.opacity = opacity * o; m.visible = o > 0.003 && p > 0.001;
    },
  };
}
// Dashed segment made of n bars, drawn on with p.
function dashed(color, n = 14, w = 0.04) {
  const parts = Array.from({ length: n }, () => bar(color, w));
  return {
    set(a, b, p, o) {
      for (let i = 0; i < n; i++) {
        const s = i / n, e = (i + 0.55) / n;
        parts[i].set(a.clone().lerp(b, s), a.clone().lerp(b, Math.max(s, Math.min(e, p))), 1, o * (p > s ? 1 : 0));
      }
    },
  };
}
// Quadratic arc lifted toward the camera (z), drawn on as a tube, with a bright travelling head.
function arc(A, B, color, lift = 1, radius = 0.03) {
  const mid = A.clone().lerp(B, 0.5); mid.z += lift * (0.5 + 0.22 * A.distanceTo(B));
  const curve = new THREE.QuadraticBezierCurve3(A, mid, B);
  const seg = 64, rad = 6;
  const geo = new THREE.TubeGeometry(curve, seg, radius, rad, false);
  const mat = new THREE.MeshBasicMaterial({ color, transparent: true, toneMapped: false, depthWrite: false });
  const m = new THREE.Mesh(geo, mat); scene.add(m);
  const head = marker(color, 0.09, 6);
  return {
    set(p, o) {
      geo.setDrawRange(0, Math.round(p * seg) * rad * 6);
      mat.opacity = o; m.visible = o > 0.003 && p > 0.001;
      const live = p > 0.001 && p < 0.999;
      head.set(live ? o : 0); if (live) head.g.position.copy(curve.getPoint(p));
    },
  };
}
function sprite(text, opts, pos) { const s = textSprite(text, opts); s.position.copy(pos); s.material.opacity = 0; s.visible = false; scene.add(s); return s; }
const fade = (s, o) => { if (!s) return; s.material.opacity = o; s.visible = o > 0.003; };

// ───────────────────────── intro: the surface z = y² − x³ − 7 ─────────────────────────
// Height is squashed with tanh so the relief reads; z = 0 is exactly the curve.
const SY = 8.6;
const surfZ = (x, y) => 1.9 * Math.tanh((y * y - x * x * x - 7) / 20);
const surface = (() => {
  const geo = new THREE.PlaneGeometry(1, 1, 120, 120);
  const pos = geo.attributes.position, col = new Float32Array(pos.count * 3);
  const cLow = new THREE.Color(0x8b5cf6), cHigh = new THREE.Color(0x22d3ee), cZero = new THREE.Color(0xffffff);
  for (let i = 0; i < pos.count; i++) {
    const x = lerp(XMIN, XMAX, pos.getX(i) + 0.5), y = pos.getY(i) * 2 * SY;
    const z = surfZ(x, y);
    pos.setXYZ(i, RX(x), RY(y), z);
    const c = (z < 0 ? cLow : cHigh).clone().lerp(cZero, Math.exp(-z * z * 6) * 0.8);
    col.set([c.r, c.g, c.b], i * 3);
  }
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, opacity: 0.4, roughness: 0.4, metalness: 0.1, side: THREE.DoubleSide, depthWrite: false, emissive: 0x1a1440, emissiveIntensity: 0.6 });
  const mesh = new THREE.Mesh(geo, mat); scene.add(mesh);
  // grid lines draped over the surface
  const lines = [], NL = 24, NS = 90;
  for (let j = 0; j <= NL; j++) {
    const y = lerp(-SY, SY, j / NL), x = lerp(XMIN, XMAX, j / NL);
    for (let k = 0; k < NS; k++) {
      const xa = lerp(XMIN, XMAX, k / NS), xb = lerp(XMIN, XMAX, (k + 1) / NS);
      lines.push(RX(xa), RY(y), surfZ(xa, y), RX(xb), RY(y), surfZ(xb, y));
      const ya = lerp(-SY, SY, k / NS), yb = lerp(-SY, SY, (k + 1) / NS);
      lines.push(RX(x), RY(ya), surfZ(x, ya), RX(x), RY(yb), surfZ(x, yb));
    }
  }
  const lg = new THREE.BufferGeometry(); lg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(lines), 3));
  const lm = new THREE.LineBasicMaterial({ color: 0x93c5fd, transparent: true, opacity: 0.25, depthWrite: false });
  const wire = new THREE.LineSegments(lg, lm); scene.add(wire);
  return { mesh, mat, wire, lm };
})();
// the z = 0 plane: a faint glass sheet with a bright edge
const zeroPlane = (() => {
  const w = RX(XMAX) - RX(XMIN), h = RY(SY) * 2;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: 0x67e8f9, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
  m.position.set((RX(XMAX) + RX(XMIN)) / 2, 0, 0); scene.add(m);
  const edge = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.PlaneGeometry(w, h)), new THREE.LineBasicMaterial({ color: 0x67e8f9, transparent: true, opacity: 0 }));
  edge.position.copy(m.position); scene.add(edge);
  return { m, edge };
})();

// ───────────────────────── the real curve as a glowing ribbon ─────────────────────────
function cubicRoots(a, b) {
  const f = (x) => x * x * x + a * x + b, roots = [];
  const N = 600, lo = -8, hi = 8;
  for (let i = 0; i < N; i++) {
    let x0 = lo + ((hi - lo) * i) / N, x1 = lo + ((hi - lo) * (i + 1)) / N;
    if (f(x0) === 0) { roots.push(x0); continue; }
    if (f(x0) * f(x1) < 0) { for (let k = 0; k < 60; k++) { const m = (x0 + x1) / 2; if (f(x0) * f(m) <= 0) x1 = m; else x0 = m; } roots.push((x0 + x1) / 2); }
  }
  return roots;
}
// Paths (world XY) covering the curve: one per component, each a lower-then-upper sweep through its left tip.
function curvePaths(a, b, M = 220) {
  const r = cubicRoots(a, b), yv = (x) => R.yOf(x, a, b), paths = [];
  const sweep = (xs) => { const lo = xs.slice().reverse().map((x) => V(RX(x), -RY(yv(x)), 0)); const up = xs.map((x) => V(RX(x), RY(yv(x)), 0)); return lo.concat(up.slice(1)); };
  const right = r[r.length - 1];
  if (r.length === 3) { // bounded oval between the two left roots
    const xs = []; for (let k = 0; k <= M / 2; k++) xs.push(r[0] + ((r[1] - r[0]) * (1 - Math.cos((Math.PI * k) / (M / 2)))) / 2);
    const p = sweep(xs); p.push(p[0].clone()); paths.push(p);
  }
  const xs = []; for (let k = 0; k <= M; k++) { const u = k / M; xs.push(right + (XMAX - right) * u * u); }
  paths.push(sweep(xs));
  return paths;
}
function ribbon(color, width, additive, maxVerts = 6 * 1400) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(maxVerts * 3), 3));
  const mat = new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending });
  const mesh = new THREE.Mesh(geo, mat); mesh.renderOrder = 2; mesh.frustumCulled = false; scene.add(mesh);
  return { geo, mat, mesh, width, n: 0, key: null, runs: [] };
}
function fillRibbon(rb, paths, key) {
  if (rb.key === key) return; rb.key = key;
  const a = rb.geo.attributes.position.array; let v = 0; rb.runs = [];
  const nrm = (p, i) => { const A = p[Math.max(0, i - 1)], B = p[Math.min(p.length - 1, i + 1)]; const dx = B.x - A.x, dy = B.y - A.y, Ln = Math.hypot(dx, dy) || 1; return [-dy / Ln, dx / Ln]; };
  const h = rb.width / 2;
  for (const p of paths) {
    const start = v;
    for (let i = 0; i < p.length - 1; i++) {
      const [nx0, ny0] = nrm(p, i), [nx1, ny1] = nrm(p, i + 1);
      const q = [p[i].x + nx0 * h, p[i].y + ny0 * h, p[i].x - nx0 * h, p[i].y - ny0 * h, p[i + 1].x + nx1 * h, p[i + 1].y + ny1 * h, p[i + 1].x - nx1 * h, p[i + 1].y - ny1 * h];
      a.set([q[0], q[1], 0, q[2], q[3], 0, q[4], q[5], 0, q[2], q[3], 0, q[6], q[7], 0, q[4], q[5], 0], v * 3); v += 6;
    }
    rb.runs.push([start, v]);
  }
  rb.n = v; rb.geo.attributes.position.needsUpdate = true;
}
// Reveal p∈[0,1]: the curve grows outward from its left tip in both directions.
function revealRibbon(rb, p) {
  if (p >= 1 || rb.runs.length !== 1) { rb.geo.setDrawRange(0, rb.n); return; }
  const [s, e] = rb.runs[0], half = Math.floor((e - s) / 12) * 6, mid = s + half;
  const k = Math.floor((p * half) / 6) * 6;
  rb.geo.setDrawRange(mid - k, 2 * k);
}
const curveGlow = ribbon(0x22d3ee, 0.42, true);
const curveCore = ribbon(0xe0fbff, 0.075, false);
function setCurve(a, b) {
  const key = a.toFixed(3) + "," + b.toFixed(3);
  if (curveCore.key === key) return;
  const P = curvePaths(a, b); fillRibbon(curveGlow, P, key); fillRibbon(curveCore, P, key);
}

// axes for the real chapters
const axisX = bar(0x64748b, 0.025), axisY = bar(0x64748b, 0.025);

// ───────────────────────── chapters 2–3: chord and tangent ─────────────────────────
const mP = marker(0x67e8f9), mQ = marker(0x67e8f9), mR3 = marker(0xfbbf24), mS = marker(0x86efac, 0.16);
const chord = bar(0xfbbf24, 0.05), chordGlow = bar(0xfbbf24, 0.22, 0.25, true);
const flipPQ = dashed(0xfbbf24);
const mD = marker(0x67e8f9), mD3 = marker(0xfbbf24), mD2 = marker(0x86efac, 0.16);
const tangent = bar(0xfbbf24, 0.05), tangentGlow = bar(0xfbbf24, 0.22, 0.25, true);
const flipD = dashed(0xfbbf24);
const ext = (A, B, before, after) => { const d = B.clone().sub(A).normalize(); return [A.clone().addScaledVector(d, -before), B.clone().addScaledVector(d, after)]; };
const [chA, chB] = ext(RV(R.P), RV(R.R3), 0.8, 0.5);
const [tgA, tgB] = ext(RV(R.D), RV(R.D3), 1.4, 0.5);

// ───────────────────────── chapters 4–8: the toy curve over F_67 ─────────────────────────
const board = (() => {
  const g = new THREE.Group(); scene.add(g);
  const span = 66 * BS + 0.5;
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(span, span), new THREE.MeshBasicMaterial({ color: 0x0b1530, transparent: true, opacity: 0, depthWrite: false }));
  sheet.position.set(0, BOARD_Y, -0.02); g.add(sheet);
  const mk = (major, base) => {
    const arr = [];
    for (let i = 0; i <= 66; i++) {
      if ((i % 11 === 0) !== major) continue;
      arr.push(TX(i), TY(0) - 0.12, -0.01, TX(i), TY(66) + 0.12, -0.01, TX(0) - 0.12, TY(i), -0.01, TX(66) + 0.12, TY(i), -0.01);
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(arr), 3));
    const m = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0x3b82f6, transparent: true, opacity: 0, depthWrite: false }));
    m.userData.base = base; g.add(m); return m;
  };
  return { g, sheet, minor: mk(false, 0.07), major: mk(true, 0.22) };
})();
const dots = TOY.points.map((P) => { const m = marker(0x67e8f9, 0.075, 4.5); m.g.position.copy(TV(P)); m.P = P; return m; });
const dotIndex = new Map(TOY.points.map((P, i) => [P.x + "," + P.y, i]));
const dotOf = (P) => dots[dotIndex.get(P.x + "," + P.y)];
// where each dot starts: a matching place on the real curve, so the curve "shatters" into the field
const dotSrc = TOY.points.map((P) => {
  const rx = R.x0 + (num(P.x) / 66) * (XMAX - 0.2 - R.x0), s = num(P.y) > 33.5 ? 1 : -1;
  return V(RX(rx), s * RY(R.yOf(rx)), 0);
});
const mirror = dashed(0x94a3b8, 30, 0.03);

// wrapped line: the 67 lattice points of y ≡ y1 + λ(x − x1) (mod 67) through P and Q
function wrapLine(P, Q, color) {
  const p = TOY.p;
  const lam = EC.mod((Q.y - P.y) * EC.inv(Q.x - P.x, p), p);
  const arr = [];
  for (let x = 0n; x < p; x++) { const y = EC.mod(P.y + lam * (x - P.x), p); arr.push(TX(x), TY(y), 0.02); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(arr), 3));
  const mat = new THREE.PointsMaterial({ color, size: 0.18, map: HALO, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, opacity: 0 });
  const pts = new THREE.Points(geo, mat); scene.add(pts);
  return { pts, mat, geo, third: TOY.neg(TOY.add(P, Q)) };
}
const G = TOY.G, G2 = TOY.cycle[2], G3 = TOY.cycle[3];
const wrapG = wrapLine(G, G2, 0xfbbf24);
const mGm3 = marker(0xfbbf24, 0.12), mG3 = marker(0x86efac, 0.13);
const flipG3 = dashed(0xfbbf24, 16, 0.035);
const mG = marker(0xffffff, 0.12);

// scalar multiplication: one arc per double / add
const hops = EC.scalarTrace.map((s) => ({ ...s, a: arc(TV(s.from), TV(s.to), s.op === "dbl" ? 0x22d3ee : 0xfbbf24, 1) }));
const hopTime = (i) => HOP0 + i * HOP_DUR;

// brute-force walk G → 2G → … → 53G
const WALK_N = Number(EC.SCALAR);
const walk = (() => {
  const arr = [];
  for (let k = 1; k < WALK_N; k++) { const a = TV(TOY.cycle[k], 0.03), b = TV(TOY.cycle[k + 1], 0.03); arr.push(a.x, a.y, a.z, b.x, b.y, b.z); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(arr), 3));
  const mat = new THREE.LineBasicMaterial({ color: 0xff4d6d, transparent: true, opacity: 0 });
  const l = new THREE.LineSegments(geo, mat); scene.add(l);
  return { l, geo, mat, head: marker(0xff4d6d, 0.11, 6) };
})();
const target = marker(0xff4d6d, 0.2, 4);

// ECDH
const E = EC.ecdh;
const aArcA = arc(TV(G), TV(E.A), 0x22d3ee, 1.1), bArcB = arc(TV(G), TV(E.B), 0xc084fc, 1.1);
const aArcS = arc(TV(E.B), TV(E.S1), 0x22d3ee, 1.3), bArcS = arc(TV(E.A), TV(E.S2), 0xc084fc, 1.3);
const mA = marker(0x22d3ee, 0.15), mB = marker(0xc084fc, 0.15), mSh = marker(0xfbbf24, 0.2, 6);
const ring = (color, r) => { const m = new THREE.Mesh(new THREE.TorusGeometry(r, 0.028, 8, 64), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0, toneMapped: false })); scene.add(m); return m; };
const shRing = ring(0xfbbf24, 0.42);

// ECDSA
const D = EC.ecdsa;
const mQk = marker(0xc084fc, 0.14), mRk = marker(0xfbbf24, 0.15), mV1 = marker(0x22d3ee, 0.13), mV2 = marker(0xc084fc, 0.13);
const wrapV = wrapLine(D.V1, D.V2, 0x86efac);
const mVm = marker(0x86efac, 0.12);
const flipV = dashed(0x86efac, 16, 0.035);
const okRing = ring(0x86efac, 0.36);

// ───────────────────────── labels (built once fonts are ready) ─────────────────────────
const L = {};
const OFF = (dx, dy) => V(dx, dy, 0.05);
function buildLabels() {
  const lab = (txt, color, pos, size = 0.38, font = SANS, weight = 800) => sprite(txt, { size, color, font, weight }, pos);
  L.z0 = lab("z = 0", "#a5f3fc", V(RX(XMAX) - 0.6, RY(SY) - 0.4, 0.02), 0.5, MONO, 700);
  L.surf = lab("z = y² − x³ − 7", "#c4b5fd", V(RX(2.2), RY(-6.4), 2.2), 0.55, MONO, 700);
  L.ax = lab("x", "#94a3b8", V(RX(XMAX) + 0.45, 0.05, 0), 0.34, MONO, 700);
  L.ay = lab("y", "#94a3b8", V(RX(0) + 0.3, RY(SY) - 0.1, 0), 0.34, MONO, 700);
  L.P = lab("P", "#a5f3fc", RV(R.P).add(OFF(-0.4, -0.3)));
  L.Q = lab("Q", "#a5f3fc", RV(R.Q).add(OFF(-0.15, 0.42)));
  L.R3 = lab("R", "#fde68a", RV(R.R3).add(OFF(0.45, 0.1)));
  L.S = lab("P + Q", "#bbf7d0", RV(R.S).add(OFF(1.0, 0)));
  L.D = lab("P", "#a5f3fc", RV(R.D).add(OFF(-0.35, 0.38)));
  L.D3 = lab("R", "#fde68a", RV(R.D3).add(OFF(0.15, 0.42)));
  L.D2 = lab("2P", "#bbf7d0", RV(R.D2).add(OFF(0.55, -0.1)));
  L.mod = lab("y² ≡ x³ + 7  (mod 67)", "#a5f3fc", V(0, TY(66) + 0.5, 0), 0.32, MONO, 700);
  L.b0 = lab("0", "#64748b", V(TX(0) - 0.3, TY(0) - 0.3, 0), 0.24, MONO, 600);
  L.bx = lab("66", "#64748b", V(TX(66), TY(0) - 0.32, 0), 0.24, MONO, 600);
  L.by = lab("66", "#64748b", V(TX(0) - 0.38, TY(66), 0), 0.24, MONO, 600);
  L.G = lab("G", "#ffffff", TV(G).add(OFF(-0.32, 0.25)), 0.34);
  L.G2 = lab("2G", "#e2e8f0", TV(G2).add(OFF(0.0, 0.3)), 0.3);
  L.Gm3 = lab("−3G", "#fde68a", TV(wrapG.third).add(OFF(0.45, 0)), 0.3);
  L.G3 = lab("3G", "#bbf7d0", TV(G3).add(OFF(0.4, 0)), 0.3);
  L.hop = EC.scalarTrace.map((s) => lab(`${EC.kOf(s.to)}G`, s.op === "dbl" ? "#a5f3fc" : "#fde68a", TV(s.to).add(OFF(0, 0.32)), 0.32));
  L.tgt = lab("? · G", "#fecdd3", TV(EC.scalarOut).add(OFF(0, 0.42)), 0.34);
  L.A = lab("A = a·G", "#a5f3fc", TV(E.A).add(OFF(0, -0.38)), 0.3);
  L.B = lab("B = b·G", "#e9d5ff", TV(E.B).add(OFF(0, 0.38)), 0.3);
  L.Sh = lab("S = ab·G", "#fde68a", TV(E.S1).add(OFF(0, -0.5)), 0.34);
  L.Qk = lab("Q = d·G", "#e9d5ff", TV(D.Q).add(OFF(0, 0.34)), 0.3);
  L.Rk = lab("R = k·G", "#fde68a", TV(D.R).add(OFF(0, 0.6)), 0.3);
  L.V1 = lab("u₁·G", "#a5f3fc", TV(D.V1).add(OFF(0, 0.32)), 0.28);
  L.V2 = lab("u₂·Q", "#e9d5ff", TV(D.V2).add(OFF(0, -0.32)), 0.28);
}

// ───────────────────────── camera ─────────────────────────
const LOOK = [0, 0.3, 0], LOOKB = [0, 0.4, 0], TILT = [0, -0.2, 0];
const cameraAt = cameraRig(camera, [
  [0, [9.5, -12.5, 6.5], [0.5, 0, -0.5]],
  [4.5, [7.5, -11, 9.0], [0.3, 0, -0.3]],
  [9.0, [1.6, -4.5, 14.5], LOOK],
  [13.6, [0, 0.3, 15.6], LOOK],
  [24.8, [0, 0.3, 15.6], LOOK],
  [26.0, [0.4, 0.4, 15.2], LOOK],
  [36.6, [0.6, 0.3, 15.0], LOOK],
  [37.6, [0, 0.3, 15.6], LOOK],
  [46.6, [0, 0.3, 15.6], LOOK],
  [49.0, [0, 0.4, 14.6], LOOKB],
  [57.6, [0, 0.4, 14.6], LOOKB],
  [60.4, [0, -5.0, 15.0], TILT],
  [68.8, [0.8, -4.6, 14.8], TILT],
  [70.0, [0, -3.4, 15.0], [0, 0.0, 0]],
  [75.6, [0, -3.4, 15.0], [0, 0.0, 0]],
  [77.0, [0, -1.0, 15.0], [0, 0.6, 0]],
  [79.6, [0, -1.0, 15.0], [0, 0.6, 0]],
  [81.0, [0, -4.8, 15.2], TILT],
  [92.8, [0.6, -4.6, 14.8], TILT],
  [94.0, [0, -1.2, 15.6], [0, 0.4, 0]],
  [96.2, [0, -1.2, 15.6], [0, 0.4, 0]],
  [97.4, [1.3, -4.8, 15.2], [1.3, -0.2, 0]],
  [110.2, [0.8, -4.6, 15.0], [1.3, -0.2, 0]],
  [111.6, [0, 0.4, 16.8], [0, 1.4, 0]],
  [113.5, [0, 0.6, 17.6], [0, 1.6, 0]],
]);

// ───────────────────────── frame ─────────────────────────
const pulse = (t, at, len = 0.6) => (t >= at && t < at + len ? 1 - (t - at) / len : 0);
const pop = (t, at, d = 0.45) => expo(prog(t, at, at + d));
const after = (t, at) => (t >= at ? 1 : 0);
const bump = (t, a, b) => Math.sin(Math.PI * prog(t, a, b));

function render(t) {
  cameraAt(t);
  stars.rotation.y = t * 0.004;
  const title = 1 - 0.55 * win(t, 9.3, 13.6, 0.4, 0.6);

  // ── intro surface and the z = 0 plane
  const sOp = win(t, 0.1, 13.4, 1.2, 1.6) * title;
  surface.mat.opacity = 0.42 * sOp; surface.lm.opacity = 0.26 * sOp;
  surface.mesh.visible = surface.wire.visible = sOp > 0.003;
  const zp = win(t, 2.4, 13.4, 1.0, 1.6) * title;
  zeroPlane.m.material.opacity = 0.1 * zp; zeroPlane.edge.material.opacity = 0.5 * zp;
  zeroPlane.m.visible = zeroPlane.edge.visible = zp > 0.003;
  fade(L.z0, win(t, 3.0, 8.8, 0.5, 0.6)); fade(L.surf, win(t, 1.2, 6.2, 0.6, 0.6));
  if (L.z0) { L.z0.quaternion.copy(camera.quaternion); L.surf.quaternion.copy(camera.quaternion); }

  // ── the real curve: drawn on at the zero crossing, morphs in chapter 1, shatters into dots in chapter 4
  const [a, b] = EC.abAt(t);
  setCurve(a, b);
  const cIn = eio(prog(t, 3.5, 6.4));
  const cOp = Math.max(t < 49 ? cIn * (1 - prog(t, 47.2, 48.4)) : 0, 0.55 * prog(t, 110.6, 111.8)) * (t < 14 ? title : 1);
  const back = t >= 25 && t < 44 ? 0.55 : 1; // the curve steps back while lines are drawn
  curveCore.mat.opacity = cOp * back; curveGlow.mat.opacity = 0.22 * cOp * (1 + 0.8 * bump(t, 5, 9));
  curveCore.mesh.visible = curveGlow.mesh.visible = cOp > 0.003;
  revealRibbon(curveCore, t < 14 ? cIn : 1); revealRibbon(curveGlow, t < 14 ? cIn : 1);

  const axO = win(t, 13.8, 46.4, 0.8, 0.8);
  axisX.set(V(RX(XMIN), 0, -0.01), V(RX(XMAX) + 0.2, 0, -0.01), 1, axO);
  axisY.set(V(RX(0), RY(-SY), -0.01), V(RX(0), RY(SY), -0.01), 1, axO);
  fade(L.ax, axO); fade(L.ay, axO);

  // ── chapter 2: P + Q
  const addOut = 1 - prog(t, 36.4, 37.0);
  mP.set(pop(t, 25.8) * addOut, 1 + 0.3 * pulse(t, 25.8)); mP.g.position.copy(RV(R.P, 0.02));
  mQ.set(pop(t, 26.5) * addOut, 1 + 0.3 * pulse(t, 26.5)); mQ.g.position.copy(RV(R.Q, 0.02));
  const chP = eio(prog(t, 28.7, 30.2));
  chord.set(chA, chB, chP, addOut * after(t, 28.6)); chordGlow.set(chA, chB, chP, addOut * after(t, 28.6));
  mR3.set(pop(t, 30.1) * addOut, 1 + 0.5 * pulse(t, 30.1)); mR3.g.position.copy(RV(R.R3, 0.02));
  flipPQ.set(RV(R.R3, 0.01), RV(R.S, 0.01), eio(prog(t, 32.1, 33.1)), addOut * after(t, 32));
  mS.set(pop(t, 33.1) * addOut, 1 + 0.8 * pulse(t, 33.1, 0.8)); mS.g.position.copy(RV(R.S, 0.03));
  fade(L.P, prog(t, 25.9, 26.3) * addOut); fade(L.Q, prog(t, 26.6, 27.0) * addOut);
  fade(L.R3, prog(t, 30.2, 30.6) * addOut); fade(L.S, prog(t, 33.2, 33.6) * addOut);

  // ── chapter 3: 2P
  const dOut = 1 - prog(t, 43.4, 44.0);
  mD.set(pop(t, 37.4) * dOut, 1 + 0.3 * pulse(t, 37.4)); mD.g.position.copy(RV(R.D, 0.02));
  const tgP = eio(prog(t, 38.3, 39.7));
  tangent.set(tgA, tgB, tgP, dOut * after(t, 38.2)); tangentGlow.set(tgA, tgB, tgP, dOut * after(t, 38.2));
  mD3.set(pop(t, 39.6) * dOut, 1 + 0.5 * pulse(t, 39.6)); mD3.g.position.copy(RV(R.D3, 0.02));
  flipD.set(RV(R.D3, 0.01), RV(R.D2, 0.01), eio(prog(t, 40.7, 41.6)), dOut * after(t, 40.6));
  mD2.set(pop(t, 41.6) * dOut, 1 + 0.8 * pulse(t, 41.6, 0.8)); mD2.g.position.copy(RV(R.D2, 0.03));
  fade(L.D, prog(t, 37.5, 37.9) * dOut); fade(L.D3, prog(t, 39.7, 40.1) * dOut); fade(L.D2, prog(t, 41.7, 42.1) * dOut);

  // ── chapter 4+: the board
  const bOut = 1 - prog(t, 110.6, 111.4);
  const dimSecp = 1 - 0.8 * win(t, 76.0, 79.8, 0.6, 0.8) - 0.75 * win(t, 93.6, 96.2, 0.5, 0.6);
  const bo = prog(t, 46.6, 48.2) * bOut * after(t, 46);
  board.sheet.material.opacity = 0.35 * bo * dimSecp;
  board.minor.material.opacity = board.minor.userData.base * bo * dimSecp;
  board.major.material.opacity = board.major.userData.base * bo * dimSecp;
  board.g.visible = bo > 0.003;
  fade(L.mod, win(t, 48.2, 110.8, 0.6, 0.6) * dimSecp);
  [L.b0, L.bx, L.by].forEach((s) => fade(s, bo * dimSecp));

  // dots fly from the real curve onto the grid
  const dimOthers = (t >= 54.2 && t < 57.3) || (t >= 61.0 && t < 68.8) || (t >= 72.4 && t < 76.2) || (t >= 83.4 && t < 93.4) || (t >= 97.6 && t < 110.4);
  dots.forEach((d, i) => {
    const P = d.P, s = 47.0 + (num(P.x) / 66) * 1.2, f = eio(prog(t, s, s + 1.1));
    d.g.position.copy(dotSrc[i]).lerp(TV(P), f);
    d.g.position.z = Math.sin(Math.PI * f) * 0.8;
    const o = prog(t, 46.9, 47.4) * bOut * after(t, 46.8) * (dimOthers ? 0.45 : 1) * dimSecp;
    d.set(o, 1 + 0.6 * pulse(t, 51.6 + (num(P.x) / 66) * 2.0, 0.5), 0x67e8f9); // mirror pairs pulse together, left to right
  });
  mirror.set(V(TX(0) - 0.2, TY(33.5), 0.01), V(TX(66) + 0.2, TY(33.5), 0.01), eio(prog(t, 51.3, 52.3)), win(t, 51.3, 54.4, 0.3, 0.5));

  // G, shown whenever the chapters use it
  const gOn = win(t, 54.3, 69.0, 0.3, 0.5) + win(t, 80.4, 93.4, 0.3, 0.5) + win(t, 97.6, 110.4, 0.3, 0.5);
  mG.set(gOn, 1 + 0.5 * pulse(t, 54.3) + 0.5 * pulse(t, 61.1)); mG.g.position.copy(TV(G, 0.04));
  fade(L.G, gOn);

  // chapter 4: G + 2G along the wrapped line, then flip
  const g2 = win(t, 54.5, 57.3, 0.3, 0.4);
  emph(dotOf(G2), g2, 0xffffff); fade(L.G2, g2);
  wrapG.geo.setDrawRange(0, Math.round(67 * prog(t, 54.8, 55.6)));
  wrapG.mat.opacity = 0.9 * win(t, 54.8, 57.3, 0.2, 0.5); wrapG.pts.visible = wrapG.mat.opacity > 0.003;
  mGm3.set(pop(t, 55.6) * (1 - prog(t, 56.9, 57.3)), 1 + 0.6 * pulse(t, 55.6)); mGm3.g.position.copy(TV(wrapG.third, 0.05));
  flipG3.set(TV(wrapG.third, 0.03), TV(G3, 0.03), eio(prog(t, 56.0, 56.6)), win(t, 56.0, 57.3, 0.1, 0.4));
  mG3.set(pop(t, 56.6) * (1 - prog(t, 57.0, 57.4)), 1 + 0.6 * pulse(t, 56.6)); mG3.g.position.copy(TV(G3, 0.05));
  fade(L.Gm3, win(t, 55.7, 57.3, 0.3, 0.4)); fade(L.G3, win(t, 56.7, 57.4, 0.3, 0.4));

  // chapter 5: double-and-add hops
  const hopOut = 1 - prog(t, 68.6, 69.2);
  hops.forEach((h, i) => {
    const s = hopTime(i), cur = t >= s && t < hopTime(i + 1), last = i === hops.length - 1;
    h.a.set(eio(prog(t, s, s + 0.6)), (cur ? 1 : 0.35) * hopOut * after(t, s));
    if (t >= s + 0.6 && t < 69.2) emph(dotOf(h.to), hopOut * (cur || last ? 1 : 0.7), h.op === "dbl" ? 0x22d3ee : 0xfbbf24, 1.35 + 0.9 * pulse(t, s + 0.6));
    fade(L.hop?.[i], (cur || last ? 1 : 0) * hopOut * prog(t, s + 0.55, s + 0.75));
  });

  // chapter 6: the trapdoor — the target, then a brute-force walk G, 2G, 3G, …
  const tgtO = win(t, 69.4, 76.2, 0.4, 0.6);
  target.set(tgtO * (0.75 + 0.25 * Math.sin(t * 6)), 1 + 0.4 * pulse(t, 69.4)); target.g.position.copy(TV(EC.scalarOut, 0.05));
  fade(L.tgt, tgtO);
  const steps = Math.max(0, Math.min(WALK_N - 1, Math.floor((t - WALK0) / WALK_DT)));
  walk.geo.setDrawRange(0, steps * 2);
  walk.mat.opacity = 0.55 * win(t, WALK0, 76.2, 0.1, 0.6); walk.l.visible = walk.mat.opacity > 0.003;
  const wk = Math.min(WALK_N, steps + 1);
  walk.head.set(win(t, WALK0, 76.2, 0.05, 0.5)); walk.head.g.position.copy(TV(TOY.cycle[wk], 0.06));
  if (t >= WALK0 && t < 76.2) for (let k = 1; k <= wk; k++) emph(dotOf(TOY.cycle[k]), 0.9 * (1 - prog(t, 75.6, 76.2)), 0xff4d6d, 1.2);

  // chapter 7: ECDH
  const eOut = 1 - prog(t, 93.2, 93.8);
  aArcA.set(eio(prog(t, 83.7, 84.7)), eOut * 0.9 * after(t, 83.7));
  bArcB.set(eio(prog(t, 84.1, 85.1)), eOut * 0.9 * after(t, 84.1));
  mA.set(pop(t, 84.7) * eOut, 1 + 0.6 * pulse(t, 84.7) + 0.5 * pulse(t, 85.6)); mA.g.position.copy(TV(E.A, 0.05));
  mB.set(pop(t, 85.1) * eOut, 1 + 0.6 * pulse(t, 85.1) + 0.5 * pulse(t, 85.6)); mB.g.position.copy(TV(E.B, 0.05));
  fade(L.A, prog(t, 84.8, 85.2) * eOut); fade(L.B, prog(t, 85.2, 85.6) * eOut);
  aArcS.set(eio(prog(t, 87.2, 88.6)), eOut * 0.9 * after(t, 87.2));
  bArcS.set(eio(prog(t, 88.4, 89.8)), eOut * 0.9 * after(t, 88.4));
  mSh.set(pop(t, 88.6) * eOut, 1 + 0.6 * pulse(t, 88.6) + 1.2 * pulse(t, 90.6, 0.9)); mSh.g.position.copy(TV(E.S1, 0.06));
  shRing.position.copy(TV(E.S1, 0.06)); shRing.material.opacity = win(t, 90.6, 93.6, 0.1, 0.4) * (1 - 0.5 * prog(t, 90.6, 91.6));
  shRing.scale.setScalar(1 + 1.2 * eout(prog(t, 90.6, 91.6))); shRing.visible = shRing.material.opacity > 0.003;
  fade(L.Sh, prog(t, 90.7, 91.1) * eOut);

  // chapter 8: ECDSA — u₁·G + u₂·Q lands on R
  const sOut = 1 - prog(t, 110.4, 111.0), vDim = 1 - 0.5 * prog(t, 105.4, 106);
  mQk.set(pop(t, 97.8) * sOut, 1 + 0.6 * pulse(t, 97.8)); mQk.g.position.copy(TV(D.Q, 0.05)); fade(L.Qk, prog(t, 97.9, 98.3) * sOut);
  mRk.set(pop(t, 100.0) * sOut, 1 + 0.6 * pulse(t, 100.0) + 1.4 * pulse(t, 105.4, 0.9)); mRk.g.position.copy(TV(D.R, 0.05)); fade(L.Rk, prog(t, 100.1, 100.5) * sOut);
  mV1.set(pop(t, 103.3) * sOut * vDim, 1 + 0.6 * pulse(t, 103.3)); mV1.g.position.copy(TV(D.V1, 0.05)); fade(L.V1, prog(t, 103.4, 103.8) * sOut * vDim);
  mV2.set(pop(t, 103.7) * sOut * vDim, 1 + 0.6 * pulse(t, 103.7)); mV2.g.position.copy(TV(D.V2, 0.05)); fade(L.V2, prog(t, 103.8, 104.2) * sOut * vDim);
  wrapV.geo.setDrawRange(0, Math.round(67 * prog(t, 104.1, 104.7)));
  wrapV.mat.opacity = 0.9 * win(t, 104.1, 106.0, 0.2, 0.5); wrapV.pts.visible = wrapV.mat.opacity > 0.003;
  mVm.set(pop(t, 104.7) * (1 - prog(t, 105.6, 106.0)), 1 + 0.6 * pulse(t, 104.7)); mVm.g.position.copy(TV(wrapV.third, 0.05));
  flipV.set(TV(wrapV.third, 0.03), TV(D.R, 0.03), eio(prog(t, 104.9, 105.4)), win(t, 104.9, 106.0, 0.1, 0.4));
  okRing.position.copy(TV(D.R, 0.06)); okRing.material.opacity = win(t, 105.4, 110.4, 0.1, 0.5);
  okRing.scale.setScalar(1 + 0.12 * Math.sin((t - 105.4) * 4) * after(t, 105.4)); okRing.visible = okRing.material.opacity > 0.003;

  renderer.render(scene, camera);
}

// ───────────────────────── wiring ─────────────────────────
export function boot() {
  return startWorld({ renderer, scene, camera, render, expose: { T, EC }, onFontsReady: buildLabels });
}

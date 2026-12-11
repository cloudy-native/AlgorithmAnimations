// Diffie-Hellman explainer: the 3D world.
// One persistent three.js scene; every frame is a pure function of film time t (seconds).
// Driven by the HyperFrames "hf-seek" event via startWorld(). Values come from window.DH (assets/dh.js).
import {
  THREE, MONO, SANS, prog, lerp, eio, eout, expo, win, V, mulberry32,
  createStage, addStarfield, addFloorGrid, textSprite, cameraRig, startWorld,
} from "../shared/js/three-kit.js";

const DH = window.DH, TOY = DH.TOY, PAINT = DH.PAINT;
const num = (b) => Number(b);

// ───────────────────────── timing (seconds) ─────────────────────────
// Change a chapter's times here and in index.html / compositions/captions.html together.
export const T = {
  intro: 0, title: 9.2, paint: 14, swap: 25, clock: 37, exch: 51, why: 69, eve: 78, real: 93, outro: 110.6, end: 113.5,
};
export const TOUR0 = 41.0, TOUR_DT = 0.29;            // chapter 3: hop i (×5) starts at TOUR0 + i·TOUR_DT
export const A0 = 51.6, A_DT = 0.42;                  // chapter 4: Alice's 6 hops
export const B0 = 54.8, B_DT = 0.19;                  // chapter 4: Bob's 15 hops
export const S0 = 61.4, SA_DT = 0.5, SB_DT = 0.2;     // chapter 4: the second leg, both finish at 64.4
export const EVE0 = 85.3, EVE_DT = 0.4;               // chapter 6: Eve's brute-force hops

const rand = mulberry32(0xd1ff1e);
const { renderer, scene, camera } = createStage({ fog: 0.016 });
const stars = addStarfield(scene, rand);
addFloorGrid(scene, { y: -8 });

// ───────────────────────── small builders (same family as the elliptic-curves episode) ─────────────────────────
function haloTexture() {
  const cv = document.createElement("canvas"); cv.width = cv.height = 128;
  const ctx = cv.getContext("2d");
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(0.25, "rgba(255,255,255,0.55)"); g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; return tex;
}
const HALO = haloTexture();
const sphereGeo = new THREE.SphereGeometry(1, 32, 20);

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
function emph(d, o, col, s = 1.35) {
  if (!d || o <= 0.003) return;
  d.mat.color.set(col); d.hm.color.set(col);
  d.mat.opacity = Math.max(d.mat.opacity, Math.min(1, o)); d.hm.opacity = Math.max(d.hm.opacity, 0.85 * Math.min(1, o));
  d.g.scale.setScalar(Math.max(d.g.scale.x, s)); d.g.visible = true;
}
function arc(A, B, color, lift = 1, radius = 0.03) {
  const mid = A.clone().lerp(B, 0.5); mid.z += lift * (0.5 + 0.22 * A.distanceTo(B));
  const curve = new THREE.QuadraticBezierCurve3(A, mid, B);
  const seg = 48, rad = 6;
  const geo = new THREE.TubeGeometry(curve, seg, radius, rad, false);
  const mat = new THREE.MeshBasicMaterial({ color, transparent: true, toneMapped: false, depthWrite: false });
  const m = new THREE.Mesh(geo, mat); scene.add(m);
  const head = marker(color, 0.09, 6);
  return {
    curve,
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
const ring = (color, r, tube = 0.028) => { const m = new THREE.Mesh(new THREE.TorusGeometry(r, tube, 8, 72), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0, toneMapped: false, depthWrite: false })); m.visible = false; scene.add(m); return m; };
const setRing = (m, pos, o, s = 1) => { m.position.copy(pos); m.material.opacity = o; m.scale.setScalar(s); m.visible = o > 0.003; };

// ───────────────────────── people: Alice, Bob (and Mallory), the channel, Eve's eye ─────────────────────────
const AX = -5.2, BX = 5.2, PY = -0.5, CH_Y = -2.3;
function person(color, x) {
  const g = new THREE.Group(); g.position.set(x, PY, 0); scene.add(g);
  const mat = new THREE.MeshPhysicalMaterial({ color, emissive: color, emissiveIntensity: 0.35, roughness: 0.25, clearcoat: 1, transparent: true, opacity: 0 });
  const head = new THREE.Mesh(sphereGeo, mat); head.scale.setScalar(0.48); head.position.y = 1.05; g.add(head);
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.78, 1.35, 32, 1), mat); body.position.y = -0.1; g.add(body);
  const edge = new THREE.Mesh(new THREE.TorusGeometry(0.78, 0.025, 8, 48), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0, toneMapped: false }));
  edge.rotation.x = Math.PI / 2; edge.position.y = -0.78; g.add(edge);
  return { g, mat, edge, set(o) { g.visible = o > 0.003; mat.opacity = 0.92 * o; edge.material.opacity = o; } };
}
const alice = person(0x22d3ee, AX), bob = person(0xc084fc, BX), mallory = person(0xff4d6d, 0);
const channel = (() => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(BX - AX - 1.6, 0.06, 0.6), new THREE.MeshBasicMaterial({ color: 0x67e8f9, transparent: true, opacity: 0, toneMapped: false, depthWrite: false }));
  m.position.set(0, CH_Y, 0); scene.add(m);
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(BX - AX - 1.2, 0.9), new THREE.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  glow.position.set(0, CH_Y, -0.05); scene.add(glow);
  return { set(o, col = 0x67e8f9) { m.visible = glow.visible = o > 0.003; m.material.opacity = 0.7 * o; glow.material.opacity = 0.18 * o; m.material.color.set(col); glow.material.color.set(col); } };
})();
const eye = (() => {
  const g = new THREE.Group(); scene.add(g);
  const lidMat = new THREE.MeshBasicMaterial({ color: 0xfda4af, transparent: true, opacity: 0, toneMapped: false });
  const lid = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.05, 8, 64), lidMat); lid.scale.y = 0.55; g.add(lid);
  const irisMat = new THREE.MeshBasicMaterial({ color: 0xff4d6d, transparent: true, opacity: 0, toneMapped: false });
  const iris = new THREE.Mesh(new THREE.CircleGeometry(0.27, 40), irisMat); g.add(iris);
  const pupil = new THREE.Mesh(new THREE.CircleGeometry(0.12, 32), new THREE.MeshBasicMaterial({ color: 0x0b0710, transparent: true, opacity: 0 })); pupil.position.z = 0.01; g.add(pupil);
  const hm = new THREE.SpriteMaterial({ map: HALO, color: 0xff4d6d, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0 });
  const h = new THREE.Sprite(hm); h.scale.setScalar(2.2); g.add(h);
  return {
    g,
    set(pos, o, open = 1, look = 0) {
      g.visible = o > 0.003; g.position.copy(pos);
      lid.scale.y = 0.08 + 0.47 * open; iris.scale.y = pupil.scale.y = Math.max(0.05, open);
      iris.position.x = pupil.position.x = 0.22 * look;
      lidMat.opacity = o; irisMat.opacity = o * open; pupil.material.opacity = o * open; hm.opacity = 0.35 * o * open;
    },
  };
})();
// intro packets: messages crossing the channel, each copied up to Eve
const NPK = 7;
const packets = Array.from({ length: NPK }, (_, i) => ({ m: marker(i % 2 ? 0xc084fc : 0x22d3ee, 0.12, 5), ghost: marker(0xff4d6d, 0.08, 5), dir: i % 2 ? -1 : 1, t0: 0.8 + i * 1.05 }));

// ───────────────────────── chapters 1–2: paint orbs ─────────────────────────
const lin = (c) => new THREE.Color().setRGB(c[0], c[1], c[2]);
const COL = Object.fromEntries(Object.entries(PAINT).map(([k, v]) => [k, lin(v)]));
function orb(r = 0.62) {
  const g = new THREE.Group(); scene.add(g);
  const mat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.28, roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.1, transparent: true, opacity: 0 });
  const s = new THREE.Mesh(sphereGeo, mat); s.scale.setScalar(r); g.add(s);
  const hm = new THREE.SpriteMaterial({ map: HALO, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0, toneMapped: false, fog: false });
  const h = new THREE.Sprite(hm); h.scale.setScalar(r * 4.2); g.add(h);
  const o = { g, mat, hm, r };
  o.set = (pos, op, col, sc = 1) => {
    g.visible = op > 0.003; g.position.copy(pos); g.scale.setScalar(Math.max(0.001, sc));
    mat.opacity = Math.min(1, op); hm.opacity = 0.45 * Math.min(1, op);
    mat.color.copy(col); mat.emissive.copy(col); hm.color.copy(col);
  };
  o.set(V(0, 0, 0), 0, COL.pub);
  return o;
}
const ORB_Y = -0.4, AS = V(AX, ORB_Y, 0), BS = V(BX, ORB_Y, 0), SEC_UP = 2.0;
const oPub = orb(0.7), oA = orb(), oB = orb(), oRedA = orb(0.42), oBlueB = orb(0.42);
const oRed2 = orb(0.42), oBlue2 = orb(0.42), oEveA = orb(0.36), oEveB = orb(0.36), oEve = orb(0.44);
const EYE_PAINT = V(0, 3.5, 0);
const EVE_A = V(-0.75, 2.2, 0), EVE_B = V(0.75, 2.2, 0), EVE_MIX = V(0, 1.9, 0.4);
// arcs (positions only) for swaps
const qArc = (A, B, lift) => { const mid = A.clone().lerp(B, 0.5); mid.y += lift; mid.z += 2.2; return new THREE.QuadraticBezierCurve3(A, mid, B); };
const swapAB = qArc(AS, BS, 1.6), swapBA = qArc(BS, AS, -1.4);
const shRingA = ring(0xfde68a, 1.0, 0.03), shRingB = ring(0xfde68a, 1.0, 0.03), neqRing = ring(0xff4d6d, 0.62, 0.025);
const colLerp = (a, b, p) => a.clone().lerp(b, p);

// ───────────────────────── chapters 3–6: the clock mod 23 ─────────────────────────
const RC = V(0, -0.1, 0), RR = 3.0;
const ang = (v) => Math.PI / 2 - (2 * Math.PI * num(v)) / num(TOY.p);
const RP = (v, z = 0) => V(RC.x + RR * Math.cos(ang(v)), RC.y + RR * Math.sin(ang(v)), z);
const dial = (() => {
  const g = new THREE.Group(); scene.add(g);
  const mat = new THREE.MeshBasicMaterial({ color: 0x3b82f6, transparent: true, opacity: 0, toneMapped: false, depthWrite: false });
  const t = new THREE.Mesh(new THREE.TorusGeometry(RR, 0.018, 6, 160), mat); t.position.copy(RC); g.add(t);
  const tickArr = [];
  for (let v = 0; v < 23; v++) { const a = ang(v), c = Math.cos(a), s = Math.sin(a); tickArr.push(RC.x + c * (RR - 0.16), RC.y + s * (RR - 0.16), 0, RC.x + c * (RR - 0.32), RC.y + s * (RR - 0.32), 0); }
  const tg = new THREE.BufferGeometry(); tg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(tickArr), 3));
  const tm = new THREE.LineBasicMaterial({ color: 0x64748b, transparent: true, opacity: 0 });
  g.add(new THREE.LineSegments(tg, tm));
  const disc = new THREE.Mesh(new THREE.CircleGeometry(RR + 0.75, 96), new THREE.MeshBasicMaterial({ color: 0x0b1530, transparent: true, opacity: 0, depthWrite: false }));
  disc.position.set(RC.x, RC.y, -0.05); g.add(disc);
  return { g, set(o) { g.visible = o > 0.003; mat.opacity = 0.55 * o; tm.opacity = 0.6 * o; disc.material.opacity = 0.35 * o; } };
})();
const beads = Array.from({ length: 23 }, (_, v) => { const m = marker(0x67e8f9, 0.1, 4.5); m.g.position.copy(RP(v, 0.02)); return m; });
// hop chains: [values], colour → arcs between consecutive values
function chain(vals, color, lift = 0.6) { return vals.slice(1).map((v, i) => arc(RP(vals[i], 0.03), RP(v, 0.03), color, lift, 0.026)); }
const tourVals = [1n, ...TOY.powers];                           // 1 → 5 → 2 → … → 1 (22 hops)
const tour = chain(tourVals, 0x67e8f9, 0.45);
const hopsA = chain(TOY.walkA, 0x22d3ee), hopsB = chain(TOY.walkB, 0xc084fc);
const hopsSA = chain(TOY.walkSA, 0x22d3ee), hopsSB = chain(TOY.walkSB, 0xc084fc);
const eveVals = [1n]; for (let k = 0; k < TOY.eveTries; k++) eveVals.push(eveVals[eveVals.length - 1] * TOY.g % TOY.p);
const hopsE = chain(eveVals, 0xff4d6d, 0.55);
const mA = marker(0x22d3ee, 0.17), mB = marker(0xc084fc, 0.17), mS = marker(0xfbbf24, 0.22, 6), mStart = marker(0xffffff, 0.15);
const sRing = ring(0xfbbf24, 0.42), aRing = ring(0x22d3ee, 0.36), bRing = ring(0xc084fc, 0.36);
// public numbers flying up to Eve in chapter 4
const EYE_CLOCK = V(0, 4.35, 0);
const flyA = marker(0x22d3ee, 0.12, 5), flyB = marker(0xc084fc, 0.12, 5);
// chapter 6: the 2048-bit clock, a dense spinning ring of points
const bigRing = (() => {
  const N = 6000, pos = new Float32Array(N * 3), col = new Float32Array(N * 3), c = new THREE.Color();
  const r2 = mulberry32(2048);
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2, rr = RR * 1.25 + (r2() - 0.5) * 0.5, zz = (r2() - 0.5) * 0.6;
    pos.set([Math.cos(a) * rr, Math.sin(a) * rr, zz], i * 3);
    c.setHSL(0.55 + 0.25 * r2(), 0.8, 0.6); col.set([c.r, c.g, c.b], i * 3);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  const m = new THREE.PointsMaterial({ size: 0.07, map: HALO, vertexColors: true, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
  const p = new THREE.Points(g, m); p.position.copy(RC); scene.add(p);
  return { p, m };
})();

// ───────────────────────── labels (built once fonts are ready) ─────────────────────────
const L = {};
function buildLabels() {
  const lab = (txt, color, pos, size = 0.38, font = SANS, weight = 800) => sprite(txt, { size, color, font, weight }, pos);
  L.alice = lab("ALICE", "#a5f3fc", V(AX, PY - 1.45, 0), 0.34, MONO, 700);
  L.bob = lab("BOB", "#e9d5ff", V(BX, PY - 1.45, 0), 0.34, MONO, 700);
  L.mal = lab("MALLORY", "#fecdd3", V(0, PY - 1.45, 0.3), 0.34, MONO, 700);
  L.eve = lab("EVE", "#fecdd3", V(0, 4.3 - 0.65, 0), 0.3, MONO, 700);
  L.pub = lab("public", "#fde68a", V(0, ORB_Y - 1.15, 0), 0.32, MONO, 700);
  L.secA = lab("secret", "#fecaca", V(AX, ORB_Y + SEC_UP + 0.7, 0), 0.3, MONO, 700);
  L.secB = lab("secret", "#bfdbfe", V(BX, ORB_Y + SEC_UP + 0.7, 0), 0.3, MONO, 700);
  L.mixA = lab("yellow + red", "#fed7aa", V(AX, ORB_Y - 1.15, 0), 0.3, MONO, 700);
  L.mixB = lab("yellow + blue", "#bbf7d0", V(BX, ORB_Y - 1.15, 0), 0.3, MONO, 700);
  L.shA = lab("Y + R + B", "#fde68a", V(AX, ORB_Y - 1.95, 0), 0.34, MONO, 700);
  L.shB = lab("Y + R + B", "#fde68a", V(BX, ORB_Y - 1.95, 0), 0.34, MONO, 700);
  L.eveMix = lab("Y + R + Y + B  ≠", "#fecdd3", V(0, EVE_MIX.y - 0.95, 0.4), 0.3, MONO, 700);
  L.num = Array.from({ length: 23 }, (_, v) => {
    const a = ang(v), p = V(RC.x + (RR + 0.48) * Math.cos(a), RC.y + (RR + 0.48) * Math.sin(a), 0.02);
    return lab(String(v), "#cbd5e1", p, 0.3, MONO, 700);
  });
  L.mod = lab("× 5  (mod 23)", "#a5f3fc", V(RC.x, RC.y + 0.25, 0.02), 0.42, MONO, 700);
  L.modA = lab("× 19", "#a5f3fc", V(RC.x - 0.9, RC.y, 0.02), 0.38, MONO, 700);
  L.modB = lab("× 8", "#e9d5ff", V(RC.x + 0.9, RC.y, 0.02), 0.38, MONO, 700);
  L.sh = lab("2", "#fde68a", V(RC.x, RC.y + 0.1, 0.02), 1.3, SANS, 900);
  L.big = lab("p ≈ 2²⁰⁴⁸", "#a5f3fc", V(RC.x, RC.y + 0.1, 0.02), 0.6, MONO, 700);
  L.eveQ = lab("5^? = 8", "#fecdd3", V(RC.x, RC.y + 0.1, 0.02), 0.5, MONO, 700);
}

// ───────────────────────── camera ─────────────────────────
const LOOK = [0, 0.2, 0], CL = [0, 0.15, 0];
const cameraAt = cameraRig(camera, [
  [0, [-6.5, 3.6, 12.5], [0, 0.4, 0]],
  [8.8, [2.5, 1.2, 14.6], [0, 0.6, 0]],
  [13.6, [0, 0.4, 15.4], LOOK],
  [24.8, [0, 0.4, 15.0], LOOK],
  [25.6, [0, 0.6, 15.6], LOOK],
  [36.6, [0.4, 0.4, 15.0], LOOK],
  [38.0, [0, 0.2, 14.4], CL],
  [50.6, [0.3, 0.2, 14.2], CL],
  [51.6, [0, 0.2, 14.8], CL],
  [68.6, [0.3, 0.2, 14.6], CL],
  [70.0, [0, 0.4, 15.6], [0, 0.6, 0]],
  [77.6, [0, 0.4, 15.6], [0, 0.6, 0]],
  [78.8, [0, 0.2, 14.4], CL],
  [88.2, [0.3, 0.2, 14.2], CL],
  [90.0, [0, 0.2, 17.0], CL],
  [92.8, [0, 0.2, 17.4], CL],
  [94.0, [0, 0.4, 16.0], [0, 0.4, 0]],
  [103.6, [0, 0.4, 16.0], [0, 0.4, 0]],
  [104.6, [0, 0.8, 15.2], [0, 0.2, 0]],
  [110.2, [0.4, 0.8, 14.8], [0, 0.2, 0]],
  [111.6, [0, 0.4, 16.8], [0, 1.2, 0]],
  [113.5, [0, 0.6, 17.6], [0, 1.4, 0]],
]);

// ───────────────────────── frame ─────────────────────────
const pulse = (t, at, len = 0.6) => (t >= at && t < at + len ? 1 - (t - at) / len : 0);
const pop = (t, at, d = 0.45) => expo(prog(t, at, at + d));
const after = (t, at) => (t >= at ? 1 : 0);
const bumpf = (t, a, b) => Math.sin(Math.PI * prog(t, a, b));
// Run a hop chain: hop i starts at t0 + i·dt and lasts min(0.9·dt, 0.5). Returns the value index reached.
function runChain(arcs, t, t0, dt, o, trail = 0.3) {
  const d = Math.min(dt * 0.9, 0.5); let reached = 0;
  arcs.forEach((a, i) => {
    const s = t0 + i * dt, cur = t >= s && t < s + dt;
    a.set(eio(prog(t, s, s + d)), (cur ? 1 : trail) * o * after(t, s));
    if (t >= s + d) reached = i + 1;
  });
  return reached;
}
const hideChain = (arcs) => arcs.forEach((a) => a.set(0, 0));

function render(t) {
  cameraAt(t);
  stars.rotation.y = t * 0.004;
  const title = 1 - 0.55 * win(t, 9.3, 13.6, 0.4, 0.6);

  // ── intro + chapter 7 coda: the people and the open channel
  const pplIntro = win(t, 0.2, 13.6, 0.8, 0.8) * title;
  const pplCoda = win(t, 103.8, 110.6, 0.6, 0.6);
  const ppl = Math.max(pplIntro, pplCoda);
  alice.set(ppl); bob.set(ppl);
  fade(L.alice, ppl); fade(L.bob, ppl);
  const signed = prog(t, 107.2, 107.8);
  channel.set(Math.max(pplIntro, pplCoda), signed > 0 && t < 110.6 ? 0x86efac : 0x67e8f9);
  packets.forEach((pk, i) => {
    const u = prog(t, pk.t0, pk.t0 + 1.6), on = t >= pk.t0 && u < 1 ? 1 : 0;
    const x = pk.dir > 0 ? lerp(AX + 0.9, BX - 0.9, eio(u)) : lerp(BX - 0.9, AX + 0.9, eio(u));
    pk.m.set(on * pplIntro, 1); pk.m.g.position.set(x, CH_Y + 0.25, 0.1);
    const gu = prog(t, pk.t0 + 0.6, pk.t0 + 1.6), gon = t >= 3.6 && t >= pk.t0 + 0.6 && gu < 1 ? 1 : 0; // after Eve opens, each message is copied up
    const gx = pk.dir > 0 ? lerp(AX + 0.9, BX - 0.9, eio(prog(t, pk.t0, pk.t0 + 1.6))) : lerp(BX - 0.9, AX + 0.9, eio(prog(t, pk.t0, pk.t0 + 1.6)));
    pk.ghost.set(gon * pplIntro * (1 - gu * 0.6), 1);
    pk.ghost.g.position.set(lerp(gx, 0, eout(gu)), lerp(CH_Y + 0.25, 3.3, eout(gu)), 0.1);
  });

  // Mallory in the middle (chapter 7 coda): taps the line, then a signature shuts her out
  const mal = win(t, 104.2, 110.4, 0.5, 0.5) * (1 - 0.7 * signed);
  mallory.set(mal); mallory.g.position.set(0, PY - 0.2 + 0.4 * (1 - eout(prog(t, 104.2, 104.9))), 0.4);
  fade(L.mal, mal);

  // Eve's eye: intro → paint → clock chapters
  const eyeIntro = win(t, 3.4, 13.6, 0.5, 0.8) * title;
  const eyePaint = win(t, 25.2, 36.8, 0.5, 0.5);
  const eyeClock = win(t, 57.8, 68.8, 0.4, 0.5) + win(t, 78.2, 88.4, 0.4, 0.6);
  const blink = 1 - bumpf(t, 6.2, 6.45) - bumpf(t, 30.0, 30.25);
  const eyeO = Math.max(eyeIntro, eyePaint, eyeClock);
  const eyePos = t < 40 ? (t < 20 ? V(0, 3.6, 0) : EYE_PAINT) : EYE_CLOCK;
  eye.set(eyePos, eyeO, Math.max(0.05, blink * eout(Math.min(1, prog(t, 3.4, 4.0) + after(t, 20)))), Math.sin(t * 0.9) * 0.6);
  fade(L.eve, eyeO * (t < 40 ? 1 : 0)); if (L.eve) L.eve.position.set(eyePos.x, eyePos.y - 0.65, 0);

  // ── chapters 1–2: paint
  const paintOut = 1 - prog(t, 36.6, 37.2);
  const pin = after(t, 14.2);
  // public yellow appears in the middle, then splits to both sides
  const split = eio(prog(t, 15.4, 16.8));
  oPub.set(V(0, ORB_Y, 0), pop(t, 14.4) * (1 - prog(t, 15.3, 15.5)) * pin, COL.pub, 1 + 0.2 * pulse(t, 14.4));
  fade(L.pub, win(t, 14.6, 16.4, 0.3, 0.4));
  // the side orbs: yellow → own mix → (swap) → other's mix → + own secret = shared
  const mixA = prog(t, 21.6, 22.6), mixB = prog(t, 22.0, 23.0);
  const swap = eio(prog(t, 25.6, 27.2));
  const fin = prog(t, 30.2, 31.2), finB = prog(t, 30.5, 31.5);
  // Alice's orb, the one she sends
  let pA = AS.clone().lerp(V(0, ORB_Y, 0), 1 - split);
  if (t >= 25.6) pA = swapAB.getPoint(swap);
  let cA = colLerp(COL.pub, COL.alice, mixA);
  if (t >= 27.2) cA = colLerp(COL.alice, COL.shared, finB);      // at Bob's: + blue
  oA.set(pA, after(t, 15.3) * paintOut, cA, 1 + 0.25 * pulse(t, 22.6) + 0.35 * pulse(t, 31.5, 0.8));
  let pB = BS.clone().lerp(V(0, ORB_Y, 0), 1 - split);
  if (t >= 25.6) pB = swapBA.getPoint(swap);
  let cB = colLerp(COL.pub, COL.bob, mixB);
  if (t >= 27.2) cB = colLerp(COL.bob, COL.shared, fin);         // at Alice's: + red
  oB.set(pB, after(t, 15.3) * paintOut, cB, 1 + 0.25 * pulse(t, 23.0) + 0.35 * pulse(t, 31.2, 0.8));
  // secrets drop in (first mix, then again after the swap)
  const SA = V(AX, ORB_Y + SEC_UP, 0), SB = V(BX, ORB_Y + SEC_UP, 0);
  oRedA.set(SA.clone().lerp(AS, eio(prog(t, 20.9, 21.6))), pop(t, 17.9) * (1 - prog(t, 21.5, 21.7)), COL.red, 1 + 0.25 * pulse(t, 17.9));
  oBlueB.set(SB.clone().lerp(BS, eio(prog(t, 21.3, 22.0))), pop(t, 18.9) * (1 - prog(t, 21.9, 22.1)), COL.blue, 1 + 0.25 * pulse(t, 18.9));
  fade(L.secA, win(t, 18.0, 21.3, 0.3, 0.3)); fade(L.secB, win(t, 19.0, 21.7, 0.3, 0.3));
  oRed2.set(SA.clone().lerp(AS, eio(prog(t, 29.5, 30.2))), pop(t, 28.8) * (1 - prog(t, 30.1, 30.3)), COL.red);
  oBlue2.set(SB.clone().lerp(BS, eio(prog(t, 29.8, 30.5))), pop(t, 29.0) * (1 - prog(t, 30.4, 30.6)), COL.blue);
  fade(L.mixA, win(t, 22.7, 25.5, 0.3, 0.3)); fade(L.mixB, win(t, 23.1, 25.5, 0.3, 0.3));
  // same colour: rings at both sides
  const same = win(t, 32.0, 36.6, 0.2, 0.5);
  setRing(shRingA, V(AX, ORB_Y, 0.05), same * (1 - 0.5 * prog(t, 32.0, 33.0)), 1 + 0.5 * eout(prog(t, 32.0, 33.0)));
  setRing(shRingB, V(BX, ORB_Y, 0.05), same * (1 - 0.5 * prog(t, 32.0, 33.0)), 1 + 0.5 * eout(prog(t, 32.0, 33.0)));
  fade(L.shA, same); fade(L.shB, same);
  // Eve copies both mixtures as they pass, then pours them together: the wrong colour
  const cp = eout(prog(t, 26.0, 27.4)), eveMerge = eio(prog(t, 34.9, 35.7));
  const eveOn = after(t, 26.0) * paintOut;
  oEveA.set(swapAB.getPoint(0.5).lerp(EVE_A, cp).lerp(EVE_MIX, eveMerge), eveOn * (1 - prog(t, 35.6, 35.7)), COL.alice);
  oEveB.set(swapBA.getPoint(0.5).lerp(EVE_B, cp).lerp(EVE_MIX, eveMerge), eveOn * (1 - prog(t, 35.6, 35.7)), COL.bob);
  oEve.set(EVE_MIX, pop(t, 35.6) * paintOut, COL.eve, 1 + 0.3 * pulse(t, 35.6));
  setRing(neqRing, EVE_MIX.clone().setZ(0.45), win(t, 35.7, 36.8, 0.2, 0.3));
  fade(L.eveMix, win(t, 35.8, 36.9, 0.2, 0.3));

  // ── chapters 3–6: the clock
  const dialO = win(t, 37.4, 92.6, 0.8, 0.8) * (1 - 0.9 * win(t, 69.4, 77.8, 0.5, 0.6));
  dial.set(dialO);
  beads.forEach((b, v) => {
    const o = pop(t, 37.6 + v * 0.06) * dialO * (1 - prog(t, 88.6, 89.6)) * (v === 0 ? 0.35 : 1);
    b.set(o, 1, 0x67e8f9);
    fade(L.num?.[v], o * 0.9);
  });
  // chapter 3: the ×5 tour visits every non-zero number
  const tourO = 1 - prog(t, 50.4, 51.2);
  const tr = runChain(tour, t, TOUR0, TOUR_DT, tourO, 0.28);
  if (t >= TOUR0 && t < 51.2) for (let i = 1; i <= tr; i++) emph(beads[num(tourVals[i])], tourO, 0x67e8f9, 1.3 + 0.9 * pulse(t, TOUR0 + (i - 1) * TOUR_DT + 0.26, 0.4));
  fade(L.mod, win(t, 40.4, 50.8, 0.3, 0.5));
  // start marker: 1
  const startO = win(t, 40.6, 50.8, 0.3, 0.4) + win(t, 51.3, 58.0, 0.3, 0.4) + win(t, 84.8, 88.4, 0.3, 0.4);
  mStart.set(startO, 1 + 0.5 * pulse(t, 40.6)); mStart.g.position.copy(RP(1, 0.05));

  // chapter 4: Alice's and Bob's walks, publish, second leg
  const exO = 1 - prog(t, 68.6, 69.2);
  const ra = runChain(hopsA, t, A0, A_DT, exO * (1 - 0.7 * prog(t, 54.6, 55.0)));
  const rb = runChain(hopsB, t, B0, B_DT, exO * (1 - 0.7 * prog(t, 57.8, 58.2)));
  if (t < A0) hideChain(hopsA); if (t < B0) hideChain(hopsB);
  const fadeFirst = 1 - prog(t, 61.0, 61.4);
  hopsA.forEach((a, i) => t >= 61.0 && a.set(1, 0.3 * fadeFirst * after(t, A0 + i * A_DT)));
  hopsB.forEach((a, i) => t >= 61.0 && a.set(1, 0.3 * fadeFirst * after(t, B0 + i * B_DT)));
  const aDone = A0 + 5 * A_DT + 0.38, bDone = B0 + 14 * B_DT + 0.17;
  mA.set(pop(t, aDone) * exO, 1 + 0.7 * pulse(t, aDone)); mA.g.position.copy(RP(TOY.A, 0.06));
  mB.set(pop(t, bDone) * exO, 1 + 0.7 * pulse(t, bDone)); mB.g.position.copy(RP(TOY.B, 0.06));
  setRing(aRing, RP(TOY.A, 0.06), win(t, aDone, 61.2, 0.1, 0.3) * (1 - 0.5 * prog(t, aDone, aDone + 0.8)), 1 + 0.8 * eout(prog(t, aDone, aDone + 0.8)));
  setRing(bRing, RP(TOY.B, 0.06), win(t, bDone, 61.2, 0.1, 0.3) * (1 - 0.5 * prog(t, bDone, bDone + 0.8)), 1 + 0.8 * eout(prog(t, bDone, bDone + 0.8)));
  // publish: copies of 8 and 19 rise to Eve
  const fu = eout(prog(t, 58.3, 59.6)), fo = win(t, 58.3, 60.4, 0.1, 0.5);
  flyA.set(fo); flyA.g.position.copy(RP(TOY.A, 0.1).lerp(EYE_CLOCK.clone().add(V(-0.4, -0.4, 0)), fu));
  flyB.set(fo); flyB.g.position.copy(RP(TOY.B, 0.1).lerp(EYE_CLOCK.clone().add(V(0.4, -0.4, 0)), fu));
  // second leg: Alice ×19 six times, Bob ×8 fifteen times, both finish at 64.4
  runChain(hopsSA, t, S0, SA_DT, exO); runChain(hopsSB, t, S0, SB_DT, exO);
  if (t < S0) { hideChain(hopsSA); hideChain(hopsSB); }
  fade(L.modA, win(t, 61.2, 64.4, 0.3, 0.3)); fade(L.modB, win(t, 61.2, 64.4, 0.3, 0.3));
  const sAt = 64.5, sOut = 1 - prog(t, 68.8, 69.4);
  mS.set(pop(t, sAt) * sOut, 1 + 1.0 * pulse(t, sAt, 0.9)); mS.g.position.copy(RP(TOY.S1, 0.08));
  setRing(sRing, RP(TOY.S1, 0.08), win(t, sAt, 69.4, 0.1, 0.5) * (1 - 0.4 * prog(t, sAt, sAt + 1)), 1 + 1.0 * eout(prog(t, sAt, sAt + 1)));
  fade(L.sh, win(t, 65.0, 68.6, 0.3, 0.4));

  // chapter 6: Eve brute-forces 5^k = 8, then the clock explodes to 2048 bits
  const eveO = 1 - prog(t, 88.4, 88.9);
  const re = runChain(hopsE, t, EVE0, EVE_DT, eveO, 0.4);
  if (t < EVE0) hideChain(hopsE);
  if (t >= EVE0 && t < 88.9) for (let i = 1; i <= re; i++) emph(beads[num(eveVals[i])], eveO, 0xff4d6d, 1.3 + 0.9 * pulse(t, EVE0 + (i - 1) * EVE_DT + 0.36, 0.4));
  const hit = EVE0 + 5 * EVE_DT + 0.36;
  if (t >= hit && t < 88.9) emph(beads[8], eveO, 0xfbbf24, 1.6 + 1.2 * pulse(t, hit, 0.6));
  fade(L.eveQ, win(t, 81.7, 85.1, 0.3, 0.3));
  const big = win(t, 88.8, 93.0, 0.8, 0.6);
  bigRing.m.opacity = 0.9 * big; bigRing.p.visible = big > 0.003;
  bigRing.p.rotation.z = -t * 0.35; bigRing.p.scale.setScalar(0.6 + 0.4 * eout(prog(t, 88.8, 90.2)));
  fade(L.big, win(t, 89.4, 92.8, 0.4, 0.5));

  renderer.render(scene, camera);
}

// ───────────────────────── wiring ─────────────────────────
export function boot() {
  return startWorld({ renderer, scene, camera, render, expose: { T, DH }, onFontsReady: buildLabels });
}

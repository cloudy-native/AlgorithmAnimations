// SHA-256 explainer: the 3D world.
// One persistent three.js scene; every frame is a pure function of film time t (seconds).
// Driven by the HyperFrames "hf-seek" event via startWorld(). Values come from window.SHA (assets/sha.js).
import {
  THREE, MONO, SANS, prog, lerp, eio, eout, expo, win, V, mulberry32, valueAt, lastEventTime,
  rampColor, byteColor, unitBox, unitEdges, createStage, addStarfield, addFloorGrid, labelPlane, drawLabel, textSprite,
  makeGlassCube, setGlassLook, cameraRig, startWorld,
} from "../shared/js/three-kit.js";

const S = window.SHA;
const B = S.blk; // the one 64-byte block of "abc"
const R = B.rounds;
const hx = S.hex8;

// ───────────────────────── timing (seconds) ─────────────────────────
// Change a chapter's times here and in index.html / compositions/captions.html together.
export const T = {
  intro: 0, title: 9, pad: 14, sched: 25, init: 38, s1: 46, ch: 53, maj: 60, s0: 66, kw: 69, sum: 75,
  rounds: 81, ff: 93, aval: 100, merkle: 105.4, outro: 110.6, end: 113.5,
};
const SPAWN_START = 28.8, SPAWN_GAP = 0.13;      // schedule words 16..63
const SHIFT_A = 77.8, SHIFT_B = 79.2;            // round-1 register shift
export const ROUND_START = 81.6, ROUND_DUR = 0.17; // rounds 2..64 (round k starts at ROUND_START + (k-2)*ROUND_DUR)
const FF_DROP = 94.8, FF_LAND = 95.8;            // feed-forward

const rand = mulberry32(0x5a256);
const { renderer, scene, camera } = createStage();
const stars = addStarfield(scene, rand);
addFloorGrid(scene);
const wordColor = (w, out = new THREE.Color()) => rampColor((w >>> 0) / 4294967296, out);
const tmpC = new THREE.Color();

// ───────────────────────── label painters ─────────────────────────
function paintByte(L, v, mode) {
  drawLabel(L, mode + v, (ctx, s) => {
    if (mode === "char") {
      ctx.fillStyle = "#ffffff"; ctx.font = `700 ${s * 0.56}px ${SANS}`;
      ctx.fillText(String.fromCharCode(v) === " " ? "␣" : String.fromCharCode(v), s / 2, s * 0.46);
      ctx.fillStyle = "rgba(255,255,255,0.55)"; ctx.font = `500 ${s * 0.16}px ${MONO}`;
      ctx.fillText(S.hex2(v), s / 2, s * 0.85);
    } else {
      ctx.fillStyle = v ? "#ffffff" : "rgba(255,255,255,0.45)"; ctx.font = `700 ${s * 0.42}px ${MONO}`;
      ctx.fillText(S.hex2(v), s / 2, s * 0.5);
    }
  });
}
// A 32-bit word as two lines of four hex digits, with an optional name on top.
function paintWord(L, w, name = "", nameColor = "#a5f3fc") {
  drawLabel(L, name + w, (ctx, s) => {
    const h = hx(w);
    const y0 = name ? 0.4 : 0.33, dy = name ? 0.3 : 0.34;
    if (name) { ctx.fillStyle = nameColor; ctx.font = `700 ${s * 0.17}px ${MONO}`; ctx.fillText(name, s / 2, s * 0.16); }
    ctx.fillStyle = "#ffffff"; ctx.font = `700 ${s * (name ? 0.26 : 0.3)}px ${MONO}`;
    ctx.fillText(h.slice(0, 4), s / 2, s * y0); ctx.fillText(h.slice(4), s / 2, s * (y0 + dy));
  });
}

// ───────────────────────── intro: input streams + funnel ─────────────────────────
const FUNNEL_X = -9.2;
const funnel = new THREE.Group(); funnel.position.set(FUNNEL_X, 0, 0); funnel.rotation.y = Math.PI / 2; scene.add(funnel);
const funnelRings = [1.0, 0.72, 0.46].map((r, i) => {
  const m = new THREE.Mesh(new THREE.TorusGeometry(r, 0.035, 8, 64), new THREE.MeshBasicMaterial({ color: 0x67e8f9, transparent: true, opacity: 0 }));
  m.position.z = -i * 0.35; funnel.add(m); return m;
});
const bookBytes = S.bytesOf(S.BOOK), abcBytes = S.bytesOf(S.MESSAGE);
const streamCubes = bookBytes.map(() => { const cb = makeGlassCube(0.5, 0x7dd3fc, true, 96); scene.add(cb.g); return cb; });
const abcCubes = [0, 1, 2].map(() => { const cb = makeGlassCube(0.72, 0x7dd3fc, true, 128); scene.add(cb.g); return cb; });
const inTag = textSprite("INPUT · ANY SIZE", { size: 0.34, color: "#bae6fd" }); inTag.position.set(-12.2, 1.05, 0); scene.add(inTag);
const outTag = textSprite("FINGERPRINT · 256 BITS", { size: 0.36, color: "#bae6fd" }); outTag.position.set(0, 1.45, 0); scene.add(outTag);
// stream position of byte i in a pass that starts at t0 (speed v, gap g); returns x
const streamX = (t, t0, i, v, g, x0) => x0 + v * (t - t0) - i * g;
const PASSES = [[3.9, abcCubes], [6.7, abcCubes]];

// ───────────────────────── padding: 64 byte cubes, 8 × 8 ─────────────────────────
const BS = 0.9, GRID_Y = 0.3;
const bytePos = (i) => V(((i % 8) - 3.5) * BS, (3.5 - Math.floor(i / 8)) * BS + GRID_Y, 0);
const byteCubes = [];
for (let i = 0; i < 64; i++) { const cb = makeGlassCube(0.78, 0x7dd3fc, true, 128); scene.add(cb.g); byteCubes.push(cb); }
const BYTE_IN = (i) => (i < 3 ? 14.5 + i * 0.15 : i === 3 ? 20.9 : i < 56 ? 23.3 + (i - 4) * 0.012 : 24.0 + (i - 56) * 0.05);
const blockTag = textSprite("BLOCK · 64 BYTES · 512 BITS", { size: 0.34, color: "#bae6fd" }); blockTag.position.set(0, 4.25 + GRID_Y, 0); scene.add(blockTag);
const lenTag = textSprite("LENGTH = 24 BITS", { size: 0.28, color: "#fde68a", align: "left" }); lenTag.position.set(3.9, -3.15 + GRID_Y, 0); scene.add(lenTag);
const oneTag = textSprite("1 BIT", { size: 0.28, color: "#fde68a", align: "left" }); oneTag.position.set(3.9, 3.15 + GRID_Y, 0); scene.add(oneTag);

// ───────────────────────── message schedule: 64 word slabs ─────────────────────────
const RING_C = V(0, 0, -6), RING_R = 6.2;
const ringAngle = (k, rot) => Math.PI / 2 - (2 * Math.PI * k) / 64 + rot;
const ringPos = (k, rot, out = new THREE.Vector3()) => { const a = ringAngle(k, rot); return out.set(RING_C.x + RING_R * Math.cos(a), RING_C.y + RING_R * Math.sin(a), RING_C.z); };
function paintSlab(L, k) {
  drawLabel(L, "w" + k, (ctx, s) => { ctx.fillStyle = "#fff"; ctx.font = `700 ${s * 0.085}px ${MONO}`; ctx.fillText(hx(B.W[k]), s / 2, L.cv.height / 2); });
}
const slabs = [];
for (let k = 0; k < 64; k++) {
  const g = new THREE.Group(); scene.add(g);
  const col = wordColor(B.W[k]);
  const body = new THREE.Group(); g.add(body);
  const mat = new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.5, transparent: true, opacity: 0.6, roughness: 0.3, depthWrite: false });
  const m = new THREE.Mesh(unitBox, mat); body.add(m);
  const em = new THREE.LineBasicMaterial({ color: 0xa5f3fc, transparent: true, opacity: 0.9 });
  const e = new THREE.LineSegments(unitEdges, em); body.add(e);
  let label = null;
  if (k < 16) {
    label = labelPlane({ w: 3.3, h: 0.66, px: 512 }); label.mesh.position.z = 0.42; label.mesh.renderOrder = 6; g.add(label.mesh);
    paintSlab(label, k);
  }
  slabs.push({ g, body, mat, em, label });
}
const slabGridPos = (k) => V((k % 2 === 0 ? -1.8 : 1.8), (3.5 - Math.floor(k / 2)) * BS + GRID_Y, 0);
// Schedule links: W[t] ← W[t-2], W[t-7], W[t-15], W[t-16]
const NLINK = 32;
const linkGeo = new THREE.BufferGeometry(); linkGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(NLINK * 6), 3));
const linkMat = new THREE.LineBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.85 });
scene.add(new THREE.LineSegments(linkGeo, linkMat));
const spawnTime = (k) => SPAWN_START + (k - 16) * SPAWN_GAP;
const ringTag = textSprite("MESSAGE SCHEDULE · W0 … W63", { size: 0.42, color: "#bae6fd" }); scene.add(ringTag);
// The ring turns so the current round's word sits at the top
function ringRot(t) {
  if (t < ROUND_START) return 0;
  return (2 * Math.PI * Math.min(63, (t - ROUND_START) / ROUND_DUR + 1)) / 64;
}
const activeWord = (t) => (t >= 69 && t < ROUND_START ? 0 : t >= ROUND_START && t < ROUND_START + 63 * ROUND_DUR ? Math.min(63, Math.floor((t - ROUND_START) / ROUND_DUR) + 1) : -1);
const beamW = (() => {
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(6), 3));
  const l = new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0 })); scene.add(l); return l;
})();

// ───────────────────────── working variables a..h ─────────────────────────
const RS = 1.9;
const regX = (i) => (i - 3.5) * RS;
const REG_Y = 0;
const LETTERS = ["a", "b", "c", "d", "e", "f", "g", "h"];
const regs = LETTERS.map(() => { const cb = makeGlassCube(1.6, 0x7dd3fc, true, 256); scene.add(cb.g); return cb; });
const letterTags = LETTERS.map((l, i) => { const s = textSprite(l, { size: 0.5, color: "#e0f2fe", font: SANS, weight: 800 }); s.position.set(regX(i), REG_Y + 1.2, 0); scene.add(s); return s; });
const rootTags = S.PRIMES.slice(0, 8).map((p, i) => { const s = textSprite(`√${p}`, { size: 0.42, color: "#c4b5fd", font: SANS, weight: 700 }); s.position.set(regX(i), REG_Y - 1.3, 0); scene.add(s); return s; });
const plusTags = LETTERS.map((_, i) => { const s = textSprite("+", { size: 0.6, color: "#fde68a", font: SANS, weight: 800 }); s.position.set(regX(i), REG_Y + 1.45, 0); scene.add(s); return s; });
// value events per register slot: [{t, v}]
const evR = LETTERS.map(() => []);
(function buildEvents() {
  for (let i = 0; i < 8; i++) {
    evR[i].push({ t: -1, v: S.bookDigest[i] });
    evR[i].push({ t: 4.75 + i * 0.06, v: S.trace.digest[i] });
    evR[i].push({ t: 7.55 + i * 0.06, v: S.trace.digest[i] }); // same input, same output
    evR[i].push({ t: 38.6 + i * 0.12, v: S.H0[i] });
    evR[i].push({ t: SHIFT_B, v: R[0].out[i] });
    for (let k = 2; k <= 64; k++) evR[i].push({ t: ROUND_START + (k - 2) * ROUND_DUR + 0.04, v: R[k - 1].out[i] });
    evR[i].push({ t: FF_LAND, v: S.trace.digest[i] });
    evR[i].push({ t: 102.9 + i * 0.05, v: S.trace2.digest[i] });
  }
  evR.forEach((l) => l.sort((a, b) => a.t - b.t));
})();
// Feed-forward ghosts: H0 words drop onto the registers
const ffGhosts = LETTERS.map((_, i) => { const cb = makeGlassCube(1.1, 0xc4b5fd, true, 256); scene.add(cb.g); paintWord(cb.label, S.H0[i], "H0", "#c4b5fd"); return cb; });

// ───────────────────────── round 1 temporaries ─────────────────────────
const TEMP_Y = 2.45;
const r0 = R[0];
const TEMPS = [
  { name: "Σ1", v: r0.S1, x: regX(4), at: 51.6, to: "T1" },
  { name: "Ch", v: r0.ch, x: (regX(5) + regX(6)) / 2, at: 58.5, to: "T1" },
  { name: "Maj", v: r0.maj, x: (regX(1) + regX(2)) / 2, at: 64.6, to: "T2" },
  { name: "Σ0", v: r0.S0, x: regX(0), at: 68.0, to: "T2" },
  { name: "K0", v: r0.K, x: regX(7), at: 70.2, to: "T1" },
  { name: "W0", v: r0.W, x: regX(7) + 2.1, at: 72.6, to: "T1" },
];
const T1POS = V(regX(5), TEMP_Y, 0), T2POS = V(regX(1) - 0.6, TEMP_Y, 0);
const SUM_A = 75.6, SUM_B = 76.5;
for (const tp of TEMPS) { tp.cb = makeGlassCube(1.3, 0xfbbf24, true, 256); scene.add(tp.cb.g); paintWord(tp.cb.label, tp.v, tp.name, "#fde68a"); }
const T1 = makeGlassCube(1.4, 0xfbbf24, true, 256); scene.add(T1.g); paintWord(T1.label, r0.T1, "T1", "#fde68a");
const T2 = makeGlassCube(1.4, 0xfbbf24, true, 256); scene.add(T2.g); paintWord(T2.label, r0.T2, "T2", "#fde68a");
const NEWA = makeGlassCube(1.6, 0x86efac, true, 256); scene.add(NEWA.g); paintWord(NEWA.label, r0.out[0]);
// W0 arrives from the top of the ring
const wBeamT = 72.6;

// ───────────────────────── Merkle tree ─────────────────────────
const MK = [
  ...S.LEAVES.map((n, i) => ({ name: n, h: S.L1[i], p: V(-4.8 + i * 3.2, -2.1, 0), at: 105.9 + i * 0.12 })),
  { name: "H(A‖B)", h: S.L2[0], p: V(-3.2, 0.35, 0), at: 106.9, kids: [0, 1] },
  { name: "H(C‖D)", h: S.L2[1], p: V(3.2, 0.35, 0), at: 107.1, kids: [2, 3] },
  { name: "ROOT", h: S.ROOT, p: V(0, 2.8, 0), at: 108.0, kids: [4, 5] },
];
for (const n of MK) {
  n.cb = makeGlassCube(1.35, n.name === "ROOT" ? 0x86efac : 0x7dd3fc, true, 256); scene.add(n.cb.g); n.cb.g.position.copy(n.p);
  paintNode(n);
}
function paintNode(n) {
  drawLabel(n.cb.label, n.name, (ctx, s) => {
    ctx.fillStyle = n.name === "ROOT" ? "#bbf7d0" : "#a5f3fc"; ctx.font = `700 ${s * 0.15}px ${MONO}`; ctx.fillText(n.name, s / 2, s * 0.2);
    ctx.fillStyle = "#fff"; ctx.font = `700 ${s * 0.24}px ${MONO}`; ctx.fillText(n.h.slice(0, 4), s / 2, s * 0.46); ctx.fillText(n.h.slice(4, 8), s / 2, s * 0.72);
  });
}
const mkGeo = new THREE.BufferGeometry(); mkGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(6 * 6), 3));
const mkMat = new THREE.LineBasicMaterial({ color: 0x86efac, transparent: true, opacity: 0 });
scene.add(new THREE.LineSegments(mkGeo, mkMat));
{
  const a = mkGeo.attributes.position.array; let n = 0;
  for (const p of MK) if (p.kids) for (const k of p.kids) { const c = MK[k].p; a.set([c.x, c.y + 0.68, 0, p.p.x, p.p.y - 0.68, 0], n * 6); n++; }
}

// ───────────────────────── camera ─────────────────────────
const CAM = [
  [0, [-11.5, 1.0, 9.5], [-10.5, 0, 0]],
  [2.6, [-3.0, 1.0, 17.0], [-2.2, 0, 0]],
  [8.6, [-1.6, 0.8, 16.5], [-1.0, 0, 0]],
  [10.0, [0, 0.4, 15.5], [0, 0, 0]],
  [13.8, [0, 0.4, 15.5], [0, 0, 0]],
  [15.0, [-1.6, -0.4, 16.5], [-1.6, -0.5, 0]],
  [24.8, [-1.0, -0.3, 16.0], [-1.6, -0.5, 0]],
  [26.6, [-1.4, -0.5, 17.0], [-1.6, -0.5, 0]],
  [28.8, [3.5, 0.3, 17.0], [3.5, 0, -6]],
  [35.6, [4.2, 0.2, 16.4], [3.8, 0, -6]],
  [38.0, [2.4, 0.5, 15.5], [1.6, 0, -6]],
  [40.0, [0, 0.4, 17.5], [0, -0.3, 0]],
  [45.6, [0, 0.4, 17.0], [0, -0.3, 0]],
  [46.8, [0, 0.9, 18.0], [0, -0.6, 0]],
  [75.0, [0.6, 0.9, 18.4], [0.6, -0.6, 0]],
  [80.8, [0, 0.9, 18.4], [0, -0.6, 0]],
  [82.6, [-2.6, 1.8, 19.5], [0, 0.6, -2]],
  [92.6, [2.6, 1.4, 19.5], [0, 0.6, -2]],
  [93.6, [0, 0.9, 18.0], [0, -0.3, 0]],
  [99.8, [0, 0.9, 18.4], [0, -0.3, 0]],
  [100.6, [0, 0.9, 18.4], [0, -0.6, 0]],
  [105.2, [0, 0.9, 18.4], [0, -0.6, 0]],
  [106.2, [0, 0.3, 15.0], [0, 0.1, 0]],
  [110.4, [0, 0.3, 14.5], [0, 0.1, 0]],
  [113.5, [0, 1.5, 17.0], [0, 0.6, 0]],
];
const cameraAt = cameraRig(camera, CAM);

// ───────────────────────── frame ─────────────────────────
const tmpV = new THREE.Vector3(), tmpV2 = new THREE.Vector3();
const flashOf = (list, t, len = 0.5) => { const s = t - lastEventTime(list, t); return s >= 0 && s < len ? 1 - s / len : 0; };

// Register emphasis during round 1: which slots are being read
function regFocus(i, t) {
  const seg = [[46.2, 53.0, [4]], [53.0, 60.0, [4, 5, 6]], [60.0, 66.0, [0, 1, 2]], [66.0, 69.0, [0]], [69.0, 75.2, [7]]];
  if (t < 46.2 || t >= 75.2) return 1;
  for (const [a, b, s] of seg) if (t >= a && t < b) return s.includes(i) ? 1 : 0.32;
  return 1;
}

function render(t) {
  cameraAt(t);
  stars.rotation.y = t * 0.004;

  // ── intro streams
  const fun = win(t, 0.4, 9.2, 0.6, 0.8);
  funnel.visible = fun > 0.003;
  let gulp = 0;
  streamCubes.forEach((cb, i) => {
    const x = streamX(t, 0.4, bookBytes.length - 1 - i, 13, 0.6, -15); // reads left to right as it flows
    const near = prog(FUNNEL_X - x, 0, 1.4);
    const on = x > -24 && x < FUNNEL_X + 0.2;
    if (x >= FUNNEL_X - 0.3 && x < FUNNEL_X + 0.3) gulp = 1;
    cb.g.position.set(Math.min(x, FUNNEL_X), Math.sin(i * 1.7 + t) * 0.12, 0);
    cb.g.scale.setScalar(lerp(0.2, 1, near));
    cb.g.rotation.y = Math.sin(t * 2 + i) * 0.25;
    paintByte(cb.label, bookBytes[i], "char");
    setGlassLook(cb, byteColor(bookBytes[i], tmpC), on ? near * fun : 0, 0);
  });
  abcCubes.forEach((cb, i) => {
    let best = null;
    for (const [t0] of PASSES) { const x = streamX(t, t0, 2 - i, 11, 0.95, -15); if (x > -24 && x < FUNNEL_X + 0.2) best = x; }
    const vis = best !== null;
    const x = vis ? best : -30;
    if (vis && x >= FUNNEL_X - 0.4) gulp = 1;
    const near = prog(FUNNEL_X - x, 0, 1.4);
    cb.g.position.set(Math.min(x, FUNNEL_X), 0, 0); cb.g.scale.setScalar(lerp(0.2, 1, near));
    paintByte(cb.label, abcBytes[i], "char");
    setGlassLook(cb, byteColor(abcBytes[i], tmpC), vis ? near * fun : 0, 0.3);
  });
  funnelRings.forEach((m, j) => { m.material.opacity = (0.45 + 0.5 * gulp) * fun; m.scale.setScalar(1 + 0.08 * gulp + 0.03 * Math.sin(t * 3 + j)); });
  inTag.material.opacity = win(t, 0.6, 2.9, 0.6, 0.5);
  outTag.material.opacity = win(t, 2.6, 8.8, 0.5, 0.6);

  // ── padding grid
  const gridOut = prog(t, 25.6, 26.6);
  byteCubes.forEach((cb, i) => {
    const ti = BYTE_IN(i);
    const pop = eout(prog(t, ti, ti + 0.35));
    const vis = pop * (1 - gridOut) * (t < 14 ? 0 : 1);
    const v = S.trace.padded[i];
    cb.g.position.copy(bytePos(i));
    cb.g.scale.setScalar(Math.max(0.001, pop));
    const mode = i < 3 && t < 15.8 + i * 0.1 ? "char" : "hex";
    paintByte(cb.label, v, mode);
    const special = i === 3 || i === 63;
    const flash = Math.max(0, 1 - Math.abs(t - ti - 0.2) / 0.5) * (special ? 1.4 : 0.4);
    const dim = v === 0 ? 0.45 : 1;
    setGlassLook(cb, byteColor(v, tmpC), vis * (dim + (1 - dim) * flash), flash, special ? 0xfbbf24 : 0x7dd3fc);
  });
  blockTag.material.opacity = win(t, 18.0, 25.8, 0.5, 0.5);
  oneTag.material.opacity = win(t, 21.1, 25.6, 0.4, 0.4);
  lenTag.material.opacity = win(t, 24.2, 25.6, 0.3, 0.4);

  // ── schedule slabs
  const rot = ringRot(t);
  const ringDim = t < 38 ? 1 : t < 46 ? lerp(1, 0.35, prog(t, 38, 39.5)) : t < 93 ? 0.35 : 0.35 * (1 - prog(t, 93, 94));
  const act = activeWord(t);
  let nl = 0; const lp = linkGeo.attributes.position.array;
  for (let k = 0; k < 64; k++) {
    const sl = slabs[k];
    const home = ringPos(k, rot, tmpV);
    let vis, onRing;
    if (k < 16) {
      const appear = prog(t, 25.6, 26.4), fly = eio(prog(t, 27.0 + k * 0.05, 28.6 + k * 0.05));
      vis = appear;
      sl.g.position.copy(slabGridPos(k)).lerp(home, fly);
      const sx = lerp(3.5, 0.42, fly), sy = lerp(0.78, 1.1, fly), sz = lerp(0.78, 0.3, fly);
      // grid slabs lie flat (long axis x); on the ring they point outward
      sl.g.rotation.z = lerp(0, ringAngle(k, rot) - Math.PI / 2, fly);
      sl.body.scale.set(sx, sy, sz);
      if (sl.label) { sl.label.mat.opacity = vis * (1 - prog(t, 27.0, 27.8)); sl.label.mesh.visible = sl.label.mat.opacity > 0.003; }
      onRing = fly;
    } else {
      const ts = spawnTime(k);
      const pop = expo(prog(t, ts, ts + 0.4));
      vis = prog(t, ts, ts + 0.12);
      sl.g.position.copy(home); sl.g.rotation.z = ringAngle(k, rot) - Math.PI / 2;
      sl.body.scale.set(0.42 * pop + 0.001, 1.1, 0.3);
      onRing = 1;
      const lk = win(t, ts - 0.02, ts + 0.6, 0.05, 0.4);
      if (lk > 0.01 && nl + 4 <= NLINK) {
        for (const src of [k - 2, k - 7, k - 15, k - 16]) { const a = ringPos(src, rot, tmpV2); lp.set([a.x, a.y, a.z, home.x, home.y, home.z], nl * 6); nl++; }
      }
    }
    const isAct = k === act;
    const o = vis * (onRing > 0.99 ? ringDim : 1) * (isAct ? 1 / Math.max(ringDim, 0.01) : 1);
    sl.g.visible = o > 0.003;
    sl.mat.opacity = 0.6 * Math.min(1, o); sl.em.opacity = 0.9 * Math.min(1, o);
    sl.mat.emissiveIntensity = isAct ? 2.2 : 0.5;
    sl.em.color.set(isAct ? 0xfbbf24 : 0xa5f3fc);
  }
  for (let j = nl; j < NLINK; j++) lp.fill(0, j * 6, j * 6 + 6);
  linkGeo.attributes.position.needsUpdate = true;
  linkMat.opacity = nl ? 0.85 : 0;
  ringTag.position.set(RING_C.x, RING_C.y - RING_R - 1.2, RING_C.z); ringTag.material.opacity = win(t, 35.4, 38.6, 0.5, 0.6);

  // beam from the active word to the registers (montage) / to the W0 temp (round 1)
  let bw = 0;
  if (act >= 0) {
    const top = ringPos(act, rot, tmpV);
    const isR1 = t < ROUND_START;
    const dst = isR1 ? V(TEMPS[5].x, TEMP_Y, 0) : V(0, REG_Y + 0.9, 0);
    bw = isR1 ? win(t, wBeamT - 0.3, wBeamT + 1.0, 0.2, 0.6) : Math.exp(-Math.pow(((t - ROUND_START) % ROUND_DUR) / 0.1, 2)) * (t < ROUND_START + 63 * ROUND_DUR ? 1 : 0);
    beamW.geometry.attributes.position.array.set([top.x, top.y, top.z, dst.x, dst.y, dst.z]);
    beamW.geometry.attributes.position.needsUpdate = true;
  }
  beamW.material.opacity = bw;

  // ── registers
  const regVis = Math.max(win(t, 1.6, 14.0, 0.8, 0.5), win(t, 38.4, 105.6, 0.6, 0.6));
  const titleDim = 1 - 0.6 * win(t, 9.2, 13.8, 0.4, 0.5);
  const shiftP = t >= SHIFT_A && t < SHIFT_B ? eio(prog(t, SHIFT_A, SHIFT_B)) : 0;
  const ffFlash = Math.exp(-Math.pow((t - FF_LAND) / 0.25, 2));
  for (let i = 0; i < 8; i++) {
    const cb = regs[i];
    let x = regX(i), y = REG_Y, o = regVis * titleDim;
    // intro: the fingerprint lights up left to right as each input is swallowed
    if (t < 9) o *= prog(t, 3.15 + i * 0.06, 3.5 + i * 0.06);
    let e = valueAt(evR[i], t), v = e.v, flash = flashOf(evR[i], t, t > 81 && t < 93 ? 0.15 : 0.5);
    let edge = 0x7dd3fc;
    if (shiftP > 0) {
      x = lerp(regX(i), regX(i) + RS, shiftP);
      if (i === 7) o *= 1 - shiftP;
      if (i === 3 && shiftP > 0.5) { v = r0.out[4]; flash = Math.max(flash, 1 - (shiftP - 0.5) * 2); edge = 0x86efac; }
    }
    if (t >= 46.2 && t < SHIFT_A) o *= regFocus(i, t);
    if (t >= 102.9 && t < 105.6) edge = 0xff4d6d;
    if (t >= FF_LAND - 0.1 && t < 100) flash = Math.max(flash, ffFlash);
    cb.g.position.set(x, y, 0);
    paintWord(cb.label, v);
    setGlassLook(cb, wordColor(v, tmpC), o, flash, edge);
    cb.g.scale.setScalar(1 + flash * 0.05);
    cb.g.rotation.y = t > 81.4 && t < 93 ? Math.sin((t - 81.4) * 3 + i) * 0.12 : 0;
    letterTags[i].position.x = x;
    letterTags[i].material.opacity = win(t, 38.8, 93.4, 0.5, 0.5) * regVis * (t >= 46.2 && t < SHIFT_A ? Math.max(0.4, regFocus(i, t)) : 1) * (i === 7 ? 1 - shiftP : 1);
    rootTags[i].material.opacity = win(t, 38.9 + i * 0.12, 45.8, 0.4, 0.5);
    plusTags[i].material.opacity = win(t, FF_DROP - 0.3, FF_LAND + 0.6, 0.3, 0.4);
    // feed-forward ghosts
    const g = ffGhosts[i];
    const gIn = prog(t, 93.6 + i * 0.06, 94.2 + i * 0.06), gDrop = eio(prog(t, FF_DROP, FF_LAND));
    g.g.position.set(regX(i), lerp(TEMP_Y + 0.2, REG_Y, gDrop), 0.3);
    setGlassLook(g, wordColor(S.H0[i], tmpC), gIn * (1 - prog(t, FF_LAND - 0.2, FF_LAND)), 0.2, 0xc4b5fd);
  }
  letterTags.forEach((s) => (s.position.y = REG_Y + 1.2));

  // ── round-1 temporaries
  const sumP = eio(prog(t, SUM_A, SUM_B));
  for (const tp of TEMPS) {
    const pop = expo(prog(t, tp.at, tp.at + 0.5));
    const home = V(tp.x, TEMP_Y, 0);
    if (tp.name === "W0") { const top = ringPos(0, 0, tmpV2); home.lerp(top, 1 - eio(prog(t, tp.at - 0.1, tp.at + 0.8))); }
    const dst = tp.to === "T1" ? T1POS : T2POS;
    tp.cb.g.position.copy(home).lerp(dst, sumP);
    tp.cb.g.scale.setScalar(Math.max(0.001, pop * (1 - 0.6 * sumP)));
    const vis = pop * (1 - prog(t, SUM_B - 0.2, SUM_B)) * (t < 81 ? 1 : 0);
    const fl = Math.max(0, 1 - (t - tp.at) / 0.6) * (t >= tp.at ? 1 : 0);
    setGlassLook(tp.cb, wordColor(tp.v, tmpC), vis, fl, 0xfbbf24);
  }
  // T1, T2 → new a (T1 + T2) and e (d + T1)
  const tVis = prog(t, SUM_B - 0.25, SUM_B + 0.1);
  const fly = eio(prog(t, SHIFT_A, SHIFT_B));
  T1.g.position.copy(T1POS).lerp(V(regX(4), REG_Y, 0.25), fly);
  T2.g.position.copy(T2POS).lerp(V(regX(0) - 0.4, TEMP_Y + 0.3, 0), fly);
  setGlassLook(T1, wordColor(r0.T1, tmpC), tVis * (1 - prog(t, SHIFT_B - 0.25, SHIFT_B)) * (t < 81 ? 1 : 0), Math.max(0, 1 - (t - SUM_B) / 0.6) * (t > SUM_B ? 1 : 0), 0xfbbf24);
  setGlassLook(T2, wordColor(r0.T2, tmpC), tVis * (1 - prog(t, SHIFT_A + 0.4, SHIFT_A + 0.7)) * (t < 81 ? 1 : 0), Math.max(0, 1 - (t - SUM_B) / 0.6) * (t > SUM_B ? 1 : 0), 0xfbbf24);
  const na = prog(t, SHIFT_A + 0.4, SHIFT_A + 0.7) * (1 - prog(t, SHIFT_B - 0.01, SHIFT_B));
  NEWA.g.position.set(regX(0), lerp(TEMP_Y + 0.3, REG_Y, eio(prog(t, SHIFT_A + 0.4, SHIFT_B))), 0);
  setGlassLook(NEWA, wordColor(r0.out[0], tmpC), na, 0.6, 0x86efac);

  // ── Merkle tree
  const mOut = 1 - 0.85 * prog(t, 110.6, 111.4);
  for (const n of MK) {
    const pop = expo(prog(t, n.at, n.at + 0.5));
    n.cb.g.scale.setScalar(Math.max(0.001, pop));
    const fl = Math.max(0, 1 - (t - n.at) / 0.6) * (t >= n.at ? 1 : 0);
    setGlassLook(n.cb, rampColor(parseInt(n.h.slice(0, 8), 16) / 4294967296, tmpC), pop * mOut * (t > 105 ? 1 : 0), fl, n.name === "ROOT" ? 0x86efac : 0x7dd3fc);
  }
  mkMat.opacity = prog(t, 106.9, 107.5) * 0.8 * mOut;

  renderer.render(scene, camera);
}

// ───────────────────────── wiring ─────────────────────────
export function boot() {
  return startWorld({
    renderer, scene, camera, render, expose: { T },
    // Fonts may have arrived after the first labels were drawn: redraw them
    onFontsReady: () => {
      [...streamCubes, ...abcCubes, ...byteCubes, ...regs].forEach((cb) => cb.label && (cb.label.last = null));
      ffGhosts.forEach((g, i) => { g.label.last = null; paintWord(g.label, S.H0[i], "H0", "#c4b5fd"); });
      TEMPS.forEach((tp) => { tp.cb.label.last = null; paintWord(tp.cb.label, tp.v, tp.name, "#fde68a"); });
      T1.label.last = null; paintWord(T1.label, r0.T1, "T1", "#fde68a");
      T2.label.last = null; paintWord(T2.label, r0.T2, "T2", "#fde68a");
      NEWA.label.last = null; paintWord(NEWA.label, r0.out[0]);
      slabs.forEach((sl, k) => sl.label && ((sl.label.last = null), paintSlab(sl.label, k)));
      MK.forEach((n) => { n.cb.label.last = null; paintNode(n); });
    },
  });
}

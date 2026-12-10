// AES-256 explainer: the 3D world.
// One persistent three.js scene; every frame is a pure function of film time t (seconds).
// Driven by the HyperFrames "hf-seek" event. Byte values come from window.AES (assets/aes.js).
import {
  THREE, W, H, MONO, SANS, clamp, prog, lerp, eio, eout, expo, bump, win, V, mulberry32, valueAt, lastEventTime,
  byteColor, pathFn, unitBox, unitEdges, createStage, addStarfield, addFloorGrid, labelPlane, drawLabel, textSprite,
  makeGlassCube, setGlassLook, cameraRig, startWorld,
} from "../shared/js/three-kit.js";

const A = window.AES;

// ───────────────────────── timing (seconds) ─────────────────────────
// Change a chapter's times here and in index.html / compositions/captions.html together.
export const T = {
  intro: 0, title: 9, block: 14, key: 25, ark0: 39, sub: 45, shift: 55, mix: 63, ark1: 73,
  rounds: 79, aval: 94, outro: 104, end: 113,
};
const ARK0_CROSS = 42.2;
const ARK1_CROSS = 75.4;
const SUB_START = 46.6, SUB_STEP = 0.32;
const SHIFT_START = 55.6, SHIFT_GAP = 0.9, SHIFT_DUR = 1.3;
const MIX_START = 64.0, MIX_GAP = 2.1, MIX_DUR = 1.8;
const ROUND_START = 79.6, ROUND_DUR = 0.84; // rounds 2..14
const SPAWN_START = 30.4, SPAWN_GAP = 0.4;   // round keys 2..14

const rand = mulberry32(0xae5256);

// ───────────────────────── renderer / scene ─────────────────────────
const { renderer, scene, camera } = createStage();

// ───────────────────────── byte labels ─────────────────────────
function drawByte(L, v, mode) {
  drawLabel(L, mode + v, (ctx, s) => {
    if (mode === "char") {
      const ch = String.fromCharCode(v);
      ctx.fillStyle = "#ffffff";
      ctx.font = `700 ${s * 0.56}px ${SANS}`;
      ctx.fillText(ch === " " ? "␣" : ch, s / 2, s * 0.46);
      ctx.fillStyle = "rgba(255,255,255,0.55)";
      ctx.font = `500 ${s * 0.16}px ${MONO}`;
      ctx.fillText(A.hex(v), s / 2, s * 0.85);
    } else {
      ctx.fillStyle = "#ffffff";
      ctx.font = `700 ${s * 0.42}px ${MONO}`;
      ctx.fillText(A.hex(v), s / 2, s * 0.5);
    }
  });
}

// ───────────────────────── stars + floor ─────────────────────────
const stars = addStarfield(scene, rand);
addFloorGrid(scene);

// ───────────────────────── the state: 16 byte cubes ─────────────────────────
const S = 1.15; // grid spacing
const slot = (r, c) => V((c - 1.5) * S, (1.5 - r) * S, 0);
const makeCube = (size, shellColor) => makeGlassCube(size, shellColor);
const cubeColor = new THREE.Color();
function setCubeLook(cb, v, mode, fade, flash = 0, edgeColor = null) {
  setGlassLook(cb, byteColor(v, cubeColor), fade, flash, edgeColor);
  if (cb.label) drawByte(cb.label, v, mode);
}

const stateGroup = new THREE.Group(); scene.add(stateGroup);
const cubes = [];
for (let i = 0; i < 16; i++) { const cb = makeCube(0.92, 0x7dd3fc); stateGroup.add(cb.g); cubes.push(cb); }
const rc = (i) => [i % 4, Math.floor(i / 4)]; // FIPS order: index = r + 4c

// Second state for the avalanche comparison
const stateGroupB = new THREE.Group(); scene.add(stateGroupB);
const cubesB = [];
for (let i = 0; i < 16; i++) { const cb = makeCube(0.92, 0xfca5a5); stateGroupB.add(cb.g); cubesB.push(cb); }

// ── value events per cube: [{t, v, mode}] — the byte a cube shows is the latest event at or before t
const evA = Array.from({ length: 16 }, () => []);
const evB = Array.from({ length: 16 }, () => []);
const tr = A.trace, tr2 = A.trace2;
const SUB_TIME = [], SHIFT_ROW_START = [], MIX_COL_START = [];
(function buildEvents() {
  for (let i = 0; i < 16; i++) {
    evA[i].push({ t: -1, v: A.pt[i], mode: "char" });
    evA[i].push({ t: 19.6 + i * 0.06, v: A.pt[i], mode: "hex" });
    evA[i].push({ t: ARK0_CROSS, v: tr.round0[i], mode: "hex" });
  }
  // SubBytes, row-major reading order
  let n = 0;
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) {
    const i = r + 4 * c; SUB_TIME[i] = SUB_START + n * SUB_STEP; n++;
    evA[i].push({ t: SUB_TIME[i], v: tr.rounds[0].sub[i], mode: "hex" });
  }
  for (let r = 1; r < 4; r++) SHIFT_ROW_START[r] = SHIFT_START + (r - 1) * SHIFT_GAP;
  SHIFT_ROW_START[0] = SHIFT_START - 0.3;
  for (let i = 0; i < 16; i++) {
    const [r] = rc(i);
    evA[i].push({ t: SHIFT_ROW_START[r] + SHIFT_DUR, v: tr.rounds[0].shift[i], mode: "hex" });
  }
  for (let c = 0; c < 4; c++) {
    MIX_COL_START[c] = MIX_START + c * MIX_GAP;
    for (let r = 0; r < 4; r++) evA[r + 4 * c].push({ t: MIX_COL_START[c] + MIX_DUR / 2, v: tr.rounds[0].mix[r + 4 * c], mode: "hex" });
  }
  for (let i = 0; i < 16; i++) evA[i].push({ t: ARK1_CROSS, v: tr.rounds[0].add[i], mode: "hex" });
  for (let k = 2; k <= 14; k++) {
    const s = ROUND_START + (k - 2) * ROUND_DUR, R = tr.rounds[k - 1];
    for (let i = 0; i < 16; i++) {
      evA[i].push({ t: s + 0.05, v: R.sub[i], mode: "hex" });
      evA[i].push({ t: s + 0.25, v: R.shift[i], mode: "hex" });
      if (k < 14) evA[i].push({ t: s + 0.45, v: R.mix[i], mode: "hex" });
      evA[i].push({ t: s + 0.65, v: R.add[i], mode: "hex" });
    }
  }
  // Avalanche: both plaintexts, then both encrypt quickly
  for (let i = 0; i < 16; i++) {
    evA[i].push({ t: 94.9 + i * 0.03, v: A.pt[i], mode: "hex" });
    evB[i].push({ t: -1, v: A.pt2[i], mode: "hex" });
    evA[i].push({ t: 97.6, v: tr.round0[i], mode: "hex" });
    evB[i].push({ t: 97.6, v: tr2.round0[i], mode: "hex" });
    for (let k = 1; k <= 14; k++) {
      evA[i].push({ t: 97.6 + k * 0.13, v: tr.rounds[k - 1].add[i], mode: "hex" });
      evB[i].push({ t: 97.6 + k * 0.13, v: tr2.rounds[k - 1].add[i], mode: "hex" });
    }
    // Receiver decrypts: back to the plaintext characters
    evA[i].push({ t: 109.5 + i * 0.07, v: A.pt[i], mode: "char" });
  }
  for (const list of [...evA, ...evB]) list.sort((a, b) => a.t - b.t);
})();

// ───────────────────────── network (intro / outro) ─────────────────────────
const net = new THREE.Group(); scene.add(net);
const netMats = [];
function netMat(m, base) { m.userData.base = base; netMats.push(m); return m; }
const PA = [V(-16, -1, -6), V(-11, 1.5, -4.5), V(-6, -1, -3), V(-2.5, 0.8, -1.2), V(0, 0, 0)];
const PB = [V(0, 0, 0), V(3, 0.6, -1.4), V(7, -1, -3), V(11.5, 1.2, -4.5), V(16, -0.5, -6)];
const pathA = pathFn(PA), pathB = pathFn([...PB.slice(0, 4), V(14.0, 0.3, -4.2)]);
const nodeGeo = new THREE.IcosahedronGeometry(0.42, 1);
const nodeEdge = new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(0.5, 0));
function addNode(p, color, scale = 1) {
  const g = new THREE.Group(); g.position.copy(p); g.scale.setScalar(scale);
  const m = new THREE.Mesh(nodeGeo, netMat(new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.5, transparent: true, opacity: 0.5, roughness: 0.3 }), 0.5));
  const e = new THREE.LineSegments(nodeEdge, netMat(new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.9 }), 0.9));
  g.add(m, e); net.add(g); return g;
}
function addLink(a, b, color, base = 0.35) {
  const geo = new THREE.BufferGeometry().setFromPoints([a, b]);
  const l = new THREE.Line(geo, netMat(new THREE.LineBasicMaterial({ color, transparent: true, opacity: base }), base));
  net.add(l); return l;
}
[...PA.slice(0, 4), ...PB.slice(1)].forEach((p) => addNode(p, 0x7dd3fc));
for (let i = 0; i < PA.length - 1; i++) addLink(PA[i], PA[i + 1], 0x7dd3fc, 0.5);
for (let i = 0; i < PB.length - 1; i++) addLink(PB[i], PB[i + 1], 0x7dd3fc, 0.5);
// Background mesh of other machines
const extra = [];
for (let i = 0; i < 22; i++) {
  const p = V(-20 + rand() * 40, -6 + rand() * 12, -14 + rand() * 9);
  extra.push(p); addNode(p, 0x334a7a, 0.55);
}
for (let i = 0; i < extra.length; i++) {
  const all = [...PA, ...PB, ...extra];
  const j = Math.floor(rand() * all.length);
  if (all[j] !== extra[i]) addLink(extra[i], all[j], 0x2a3d66, 0.28);
}
// Observers: machines on the route that can copy what passes
const OBS = [
  { p: V(-11, 4.8, -7), on: PA[1], path: "A", text: '"Attack at dawn!!"' },
  { p: V(-6, -4.6, -6), on: PA[2], path: "A", text: '"Attack at dawn!!"' },
  { p: V(7, -4.4, -6), on: PB[2], path: "B", text: A.hexStr(tr.output).slice(0, 16) + "…" },
  { p: V(11.5, 4.9, -7), on: PB[3], path: "B", text: A.hexStr(tr.output).slice(0, 16) + "…" },
];
for (const o of OBS) {
  o.node = addNode(o.p, 0xf43f5e, 1.1);
  o.link = addLink(o.p, o.on, 0xf43f5e, 0.3);
  o.ring = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.03, 8, 48), netMat(new THREE.MeshBasicMaterial({ color: 0xf43f5e, transparent: true, opacity: 0.0 }), 0));
  o.ring.position.copy(o.p); net.add(o.ring);
  o.tag = textSprite("OBSERVER", { size: 0.32, color: "#fda4af" }); o.tag.position.copy(o.p).add(V(0, o.p.y > 0 ? 0.95 : -0.95, 0)); net.add(o.tag);
  o.seen = textSprite(o.text, { size: 0.42, color: o.path === "A" ? "#fecdd3" : "#fda4af" });
  o.seen.position.copy(o.p).add(V(0, o.p.y > 0 ? 1.55 : -1.55, 0)); net.add(o.seen);
}
const sender = textSprite("SENDER", { size: 0.36, color: "#bae6fd" }); sender.position.copy(PA[0]).add(V(0, -1.0, 0)); net.add(sender);
const receiver = textSprite("RECEIVER", { size: 0.36, color: "#bae6fd" }); receiver.position.copy(PB[4]).add(V(0, -1.6, 0)); net.add(receiver);
// Packet route timing
const routeA = (t) => eio(prog(t, 0.8, 8.2));
const routeB = (t) => eio(prog(t, 105.0, 109.0));
// When the packet passes each observer (found once, by sampling)
for (const o of OBS) {
  let best = 1e9, bt = 0;
  const [a, b, fn, route] = o.path === "A" ? [0.8, 8.2, pathA, routeA] : [105, 109, pathB, routeB];
  for (let t = a; t <= b; t += 0.01) { const d = fn(route(t)).distanceTo(o.on); if (d < best) { best = d; bt = t; } }
  o.tPass = bt;
}

// ───────────────────────── round keys: 15 plates on a halo ─────────────────────────
const RK = tr.roundKeys; // 15 × 16 bytes
const HALO_R = 4.75, HALO_Z = -2.6;
const haloHome = (k) => { const th = (k * 2 * Math.PI) / 15; return V(HALO_R * Math.sin(th), HALO_R * Math.cos(th), HALO_Z); };
const KEY_CENTER = V(0, -7.6, 0);
const plates = [];
for (let k = 0; k < 15; k++) {
  const g = new THREE.Group(); scene.add(g);
  const tiles = [];
  for (let i = 0; i < 16; i++) {
    const [r, c] = rc(i);
    const col = byteColor(RK[k][i]);
    const tg = new THREE.Group(); tg.position.set(c - 1.5, 1.5 - r, 0);
    const mat = new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.45, transparent: true, opacity: 0.7, roughness: 0.3, depthWrite: false });
    const m = new THREE.Mesh(unitBox, mat); m.scale.set(0.86, 0.86, 1); tg.add(m);
    const em = new THREE.LineBasicMaterial({ color: 0xc4b5fd, transparent: true, opacity: 0.8 });
    const e = new THREE.LineSegments(unitEdges, em); e.scale.set(0.86, 0.86, 1); tg.add(e);
    let label = null;
    if (k < 2) {
      label = labelPlane({ w: 0.84, h: 0.84, px: 128 }); label.mesh.position.z = 0.51; label.mesh.renderOrder = 6;
      drawByte(label, RK[k][i], "hex"); tg.add(label.mesh);
    }
    g.add(tg);
    tiles.push({ tg, m, mat, e, em, label });
  }
  const tag = textSprite(`K${k}`, { size: 0.34, color: "#ddd6fe" }); scene.add(tag);
  plates.push({ g, tiles, tag });
}
// Expansion links: round key k is built from words of keys k-2 and k-1
const linkGeo = new THREE.BufferGeometry(); linkGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(26 * 2 * 3), 3));
const linkMat = new THREE.LineBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.9 });
const expLinks = new THREE.LineSegments(linkGeo, linkMat); scene.add(expLinks);
const keyHalfTag = [textSprite("KEY · BYTES 0–15", { size: 0.3, color: "#ddd6fe" }), textSprite("KEY · BYTES 16–31", { size: 0.3, color: "#ddd6fe" })];
keyHalfTag.forEach((s) => scene.add(s));
const keyTitle = textSprite("256-BIT KEY", { size: 0.55, color: "#f5f3ff", font: SANS, weight: 800 }); scene.add(keyTitle);

// Plate use times (AddRoundKey crossing)
const ROUND_ADD_TIME = (k) => ROUND_START + (k - 2) * ROUND_DUR + 0.65;
const plateUse = (k) => (k === 0 ? ARK0_CROSS : k === 1 ? ARK1_CROSS : ROUND_ADD_TIME(k));

// ───────────────────────── S-box ─────────────────────────
const sbox = new THREE.Group(); scene.add(sbox);
sbox.position.set(6.3, 0.2, -2.8); sbox.rotation.y = -0.42;
const SB = 0.3;
const sboxInst = new THREE.InstancedMesh(unitBox, new THREE.MeshStandardMaterial({ roughness: 0.4, transparent: true, opacity: 0.85, emissive: 0xffffff, emissiveIntensity: 0.0 }), 256);
{
  const m = new THREE.Matrix4();
  for (let i = 0; i < 256; i++) {
    const r = i >> 4, c = i & 15;
    m.compose(V((c - 7.5) * SB, (7.5 - r) * SB, 0), new THREE.Quaternion(), V(SB * 0.82, SB * 0.82, SB * 0.3));
    sboxInst.setMatrixAt(i, m);
    sboxInst.setColorAt(i, byteColor(A.SBOX[i]).multiplyScalar(0.45));
  }
}
sbox.add(sboxInst);
const sboxTitle = textSprite("S-BOX · 256 ENTRIES", { size: 0.36, color: "#e0f2fe" }); sboxTitle.position.set(0, 8.6 * SB + 0.2, 0); sbox.add(sboxTitle);
const HEXD = "0123456789ABCDEF";
for (let i = 0; i < 16; i++) {
  const a = textSprite(HEXD[i], { size: 0.2, color: "#7dd3fc" }); a.position.set((i - 7.5) * SB, 8.0 * SB, 0); sbox.add(a);
  const b = textSprite(HEXD[i], { size: 0.2, color: "#7dd3fc" }); b.position.set(-8.1 * SB, (7.5 - i) * SB, 0); sbox.add(b);
}
const sboxMats = []; sbox.traverse((o) => { if (o.material) sboxMats.push(o.material); });
sboxMats.forEach((m) => (m.userData.base = m.opacity));
// One beam per byte: cube → table cell → cube
const beams = [];
for (let i = 0; i < 16; i++) {
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(9), 3));
  const l = new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0x67e8f9, transparent: true, opacity: 0 }));
  scene.add(l); beams.push(l);
}

// ───────────────────────── shift / mix helpers ─────────────────────────
const rowTags = [0, 1, 2, 3].map((r) => { const s = textSprite(`ROW ${r}  ⟵ ${r}`, { size: 0.3, color: "#a5f3fc", align: "right" }); scene.add(s); return s; });
const mixGeo = new THREE.BufferGeometry(); mixGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(12 * 3), 3));
const mixLines = new THREE.LineSegments(mixGeo, new THREE.LineBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0 }));
scene.add(mixLines);
const beamK = (() => {
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(6), 3));
  const l = new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0xc4b5fd, transparent: true, opacity: 0 }));
  scene.add(l); return l;
})();
const stateTag = textSprite("STATE · 4 × 4 BYTES", { size: 0.34, color: "#bae6fd" }); scene.add(stateTag);
const tagA = textSprite("ORIGINAL", { size: 0.34, color: "#bae6fd" }); scene.add(tagA);
const tagB = textSprite("ONE BIT FLIPPED", { size: 0.34, color: "#fecaca" }); scene.add(tagB);

// ───────────────────────── camera ─────────────────────────
const CAM = [
  [0, [-8, 2.6, 13.5], [-7, 0, -2.5]],
  [3.8, [-5, 1.8, 10.5], [-4.5, 0, -2]],
  [7.4, [0, 0.6, 7.2], [0, 0, 0]],
  [9.0, [0, 0.3, 8.6], [0, 0, 0]],
  [14.0, [0, 0.2, 9.2], [0, 0, 0]],
  [15.6, [0, 0.4, 15.6], [0, 0, 0]],
  [21.2, [0, 0.4, 15.6], [0, 0, 0]],
  [23.6, [0, 0.3, 8.8], [0, 0, 0]],
  [25.0, [0, 0.3, 8.8], [0, 0, 0]],
  [26.4, [0, -6.4, 8.2], [0, -7.6, 0]],
  [28.6, [0.4, -6.6, 7.8], [0, -7.6, 0]],
  [30.8, [0, 0.6, 17.5], [0, 0, -1]],
  [35.4, [2.8, 0.6, 16.8], [2.8, 0, -1]],
  [38.6, [3.6, 1.4, 16.0], [2.8, 0, -1]],
  [40.2, [3.2, 1.6, 8.8], [0, 0, 0]],
  [44.6, [2.6, 1.3, 8.6], [0, 0, 0]],
  [46.2, [-1.2, 1.8, 11.2], [2.6, 0, -1.6]],
  [54.6, [-0.6, 1.6, 11.0], [2.6, 0, -1.6]],
  [55.8, [0, 0.2, 9.4], [0, 0, 0]],
  [62.6, [0, 0.2, 9.4], [0, 0, 0]],
  [63.8, [1.8, 1.6, 9.4], [0.5, 0, 0]],
  [72.6, [1.2, 1.4, 9.4], [0.5, 0, 0]],
  [74.0, [-3.2, 1.5, 9.2], [0, 0, 0]],
  [77.6, [-2.4, 1.2, 9.6], [0, 0, 0]],
  [79.4, [-6, 2.2, 15.5], [0, 0, -1]],
  [90.4, [6, 1.6, 15.5], [0, 0, -1]],
  [92.0, [0, 0.3, 11.6], [0, 0.25, 0]],
  [94.4, [0, 0.3, 11.6], [0, 0.25, 0]],
  [95.8, [0, 0.4, 12.8], [0, 0, 0]],
  [103.8, [0, 0.4, 12.4], [0, 0, 0]],
  [105.2, [1.5, 1.6, 9.5], [1.5, 0, -1]],
  [107.2, [8.0, 2.2, 8.5], [7.5, 0, -3.5]],
  [109.2, [14.0, 0.55, 1.8], [14.0, 0.35, -4.2]],
  [110.6, [14.0, 0.55, 1.6], [14.0, 0.35, -4.2]],
  [113.5, [14.0, 1.8, 5.0], [14.0, 1.3, -4.2]],
];
const cameraAt = cameraRig(camera, CAM);

// ───────────────────────── frame ─────────────────────────
const tmpV = new THREE.Vector3(), tmpV2 = new THREE.Vector3();
const tmpC = new THREE.Color();

function stateTransform(t) {
  // Where the whole state block sits, and how big
  let pos = V(0, 0, 0), sc = 1;
  if (t < 9) {
    pos = pathA(routeA(t)); sc = lerp(0.2, 1, eio(prog(t, 6.6, 8.8)));
  } else if (t >= 94.4 && t < 104.2) {
    const p = eio(prog(t, 94.4, 95.6)); pos = V(lerp(0, -3.4, p), 0, 0); sc = lerp(1, 0.8, p);
  } else if (t >= 104.2) {
    const back = eio(prog(t, 104.2, 105.0));
    const startX = -3.4 * (1 - back);
    if (t < 105.0) { pos = V(startX, 0, 0); sc = lerp(0.8, 0.22, back); }
    else { pos = pathB(routeB(t)); sc = lerp(0.22, 0.5, eio(prog(t, 108.6, 109.6))); }
  }
  return { pos, sc };
}

function cubeLocal(i, t, out) {
  const [r, c] = rc(i);
  const home = slot(r, c);
  out.copy(home);
  // Block chapter: grid → reading line → grid (column-major fill)
  const line = V((i - 7.5) * 0.98, 0, 0);
  const toLine = eio(prog(t, 14.2, 15.6));
  const toGrid = eio(prog(t, 21.4 + i * 0.08, 22.4 + i * 0.08));
  if (t >= 14.2 && t < 23.8) {
    out.copy(home).lerp(line, toLine * (1 - toGrid));
  }
  // ShiftRows: row r slides left r places, wrapping bytes arc behind
  if (r > 0 && t >= SHIFT_ROW_START[r] && t < SHIFT_ROW_START[r] + SHIFT_DUR) {
    const p = eio(prog(t, SHIFT_ROW_START[r], SHIFT_ROW_START[r] + SHIFT_DUR));
    const wraps = c - r < 0;
    const dc = wraps ? 4 - r : -r;
    out.x = home.x + dc * S * p;
    if (wraps) out.z = -Math.sin(Math.PI * p) * 2.0;
    else out.z = Math.sin(Math.PI * p) * 0.25;
  }
  // MixColumns: the column gathers, spins as one, then settles
  const ms = MIX_COL_START[c];
  if (t >= ms && t < ms + MIX_DUR) {
    const p = prog(t, ms, ms + MIX_DUR);
    const k = Math.sin(Math.PI * p);
    const a = 2 * Math.PI * eio(p) + (r * Math.PI) / 2;
    out.x = home.x + k * 0.8 * Math.sin(a);
    out.z = k * (1.3 + 0.8 * Math.cos(a));
    out.y = home.y * (1 - 0.5 * k);
  }
  return out;
}

function render(t) {
  cameraAt(t);
  stars.rotation.y = t * 0.004;

  // ── network
  const netVis = Math.max(1 - prog(t, 8.4, 10.2), prog(t, 104.0, 105.4));
  net.visible = netVis > 0.003;
  for (const m of netMats) m.opacity = m.userData.base * netVis;
  for (const o of OBS) {
    const inRoute = o.path === "A" ? t < 10.5 : t > 103.5;
    const pulse = inRoute ? Math.exp(-Math.pow((t - o.tPass) / 0.35, 2)) : 0;
    o.ring.material.opacity = pulse * netVis;
    o.ring.scale.setScalar(1 + pulse * 0.6);
    o.link.material.opacity = (0.3 + pulse * 0.7) * netVis;
    const seen = inRoute ? prog(t, o.tPass - 0.1, o.tPass + 0.3) : 0;
    o.seen.material.opacity = seen * netVis;
    o.tag.material.opacity = netVis;
  }
  sender.material.opacity = netVis; receiver.material.opacity = netVis;

  // ── state block
  const { pos, sc } = stateTransform(t);
  stateGroup.position.copy(pos); stateGroup.scale.setScalar(sc);
  stateGroup.rotation.y = t >= 9 && t < 14 ? Math.sin((t - 9) * 0.6) * 0.35 : 0;
  stateGroup.rotation.x = t >= 9 && t < 14 ? -0.12 : 0;
  const titleDim = 1 - 0.55 * win(t, 9.2, 13.8, 0.4, 0.6);
  const mixAny = MIX_COL_START.map((s) => Math.sin(Math.PI * prog(t, s, s + MIX_DUR)));
  for (let i = 0; i < 16; i++) {
    const cb = cubes[i], [r, c] = rc(i);
    cubeLocal(i, t, cb.g.position);
    const e = valueAt(evA[i], t);
    // flashes when the value changes
    const since = t - lastEventTime(evA[i], t);
    let flash = since >= 0 && since < 0.5 ? (1 - since / 0.5) * (t > 23 ? 1 : 0.3) : 0;
    // SubBytes: each cube spins a full turn; new byte lands mid-spin (hidden face)
    let rotY = 0;
    if (t >= SUB_TIME[i] - 0.3 && t < SUB_TIME[i] + 0.3) rotY = 2 * Math.PI * eio(prog(t, SUB_TIME[i] - 0.3, SUB_TIME[i] + 0.3));
    // Montage: a quick quarter-wobble on each step
    if (t >= ROUND_START && t < ROUND_START + 13 * ROUND_DUR) {
      const lt = (t - ROUND_START) % ROUND_DUR;
      rotY += Math.sin(lt / ROUND_DUR * Math.PI * 2) * 0.08 * (1 + (i % 3));
    }
    cb.g.rotation.y = rotY;
    let fade = titleDim;
    // dim other columns while one mixes
    const mixOther = Math.max(...mixAny.filter((_, cc) => cc !== c));
    fade *= 1 - 0.65 * mixOther * (mixAny[c] > 0.01 ? 0 : 1);
    if (t >= 104.2) fade *= 1; // packet stays visible
    setCubeLook(cb, e.v, e.mode, fade, flash, t >= 94.4 && t < 104.2 ? 0x7dd3fc : 0x7dd3fc);
    cb.g.scale.setScalar(1 + flash * 0.06);
  }
  stateTag.position.set(0, 2.75, 0);
  stateTag.material.opacity = win(t, 22.6, 25.2, 0.5, 0.5) + win(t, 39.4, 44.6, 0.5, 0.5);

  // ── avalanche twin
  const bVis = win(t, 94.6, 104.6, 0.8, 0.6);
  stateGroupB.visible = bVis > 0.003;
  stateGroupB.position.set(lerp(0, 3.4, eio(prog(t, 94.4, 95.6))), 0, 0); stateGroupB.scale.setScalar(0.8);
  for (let i = 0; i < 16; i++) {
    const cb = cubesB[i]; const [r, c] = rc(i);
    cb.g.position.copy(slot(r, c));
    const e = valueAt(evB[i], t);
    const since = t - lastEventTime(evB[i], t);
    const flash = since >= 0 && since < 0.5 ? 1 - since / 0.5 : 0;
    const out = t >= 97.6 + 14 * 0.13;
    const differs = out && A.trace.output[i] !== A.trace2.output[i];
    const changedInput = i === 15 && !out && t > 95.2;
    const edge = differs || changedInput ? 0xff4d6d : 0xfca5a5;
    setCubeLook(cb, e.v, e.mode, bVis, flash + (changedInput ? 0.6 + 0.4 * Math.sin(t * 9) : 0), edge);
  }
  tagA.position.set(-3.4, 2.45, 0); tagA.material.opacity = win(t, 95.4, 104.2, 0.5, 0.4);
  tagB.position.set(3.4, 2.45, 0); tagB.material.opacity = win(t, 95.4, 104.2, 0.5, 0.4);

  // ── round-key plates
  const haloVis = (1 - 0.82 * win(t, 45.0, 73.4, 1.0, 1.0)) * (1 - prog(t, 94.4, 95.6));
  let linkCount = 0; const lp = linkGeo.attributes.position.array;
  for (let k = 0; k < 15; k++) {
    const P = plates[k];
    let vis, spacing, depth, ppos = V(0, 0, 0);
    if (k < 2) {
      vis = prog(t, 24.6, 25.6);
      const keyPos = V(k === 0 ? -1.75 : 1.75, KEY_CENTER.y, KEY_CENTER.z);
      const p = eio(prog(t, 28.8 + k * 0.15, 30.4 + k * 0.15));
      ppos.copy(keyPos).lerp(haloHome(k), p);
      spacing = lerp(0.68, 0.34, p); depth = lerp(0.86, 0.22, p);
      P.tiles.forEach((tl, i) => { const pop = eout(prog(t, 24.6 + i * 0.04, 25.2 + i * 0.04)); tl.tg.scale.setScalar(pop); if (tl.label) tl.label.mat.opacity = 1 - prog(t, 28.6, 29.2); });
    } else {
      const ts = SPAWN_START + (k - 2) * SPAWN_GAP;
      vis = prog(t, ts, ts + 0.2);
      const pop = expo(prog(t, ts, ts + 0.45));
      ppos.copy(haloHome(k)); spacing = 0.34 * pop; depth = 0.22;
      // expansion links from the two keys this one is built from
      const lk = win(t, ts - 0.05, ts + 0.9, 0.1, 0.4);
      if (lk > 0.01 && linkCount < 26) {
        for (const src of [k - 2, k - 1]) {
          const a = haloHome(src), b = haloHome(k);
          lp.set([a.x, a.y, a.z, b.x, b.y, b.z], linkCount * 6); linkCount++;
        }
      }
      P.tiles.forEach((tl) => tl.tg.scale.setScalar(1));
    }
    // AddRoundKey flight (keys 0 and 1 are shown in full)
    const tc = k === 0 ? ARK0_CROSS : k === 1 ? ARK1_CROSS : null;
    let flying = 0;
    if (tc !== null && t >= tc - 1.7 && t < tc + 1.5) {
      const home = ppos.clone();
      const front = V(0, 0, 2.4), back = V(0, 0, -2.0);
      if (t < tc - 0.6) { const p = eio(prog(t, tc - 1.7, tc - 0.6)); ppos.copy(home).lerp(front, p); spacing = lerp(0.34, S, p); depth = lerp(0.22, 0.1, p); }
      else if (t < tc + 0.4) { const p = prog(t, tc - 0.6, tc + 0.4); ppos.copy(front).lerp(back, p); spacing = S; depth = 0.1; }
      else { const p = eio(prog(t, tc + 0.4, tc + 1.5)); ppos.copy(back).lerp(home, p); spacing = lerp(S, 0.34, p); depth = lerp(0.1, 0.22, p); }
      flying = 1;
    }
    P.g.position.copy(ppos); P.g.scale.set(spacing, spacing, spacing);
    P.tiles.forEach((tl) => (tl.m.scale.z = depth / Math.max(spacing, 0.001)));
    P.tiles.forEach((tl) => (tl.e.scale.z = depth / Math.max(spacing, 0.001)));
    const used = t > plateUse(k) + 0.6 && t < 94.4 ? 0.4 : 1;
    const useFlash = Math.exp(-Math.pow((t - plateUse(k)) / 0.18, 2));
    const o = vis * (flying ? 1 : haloVis) * used;
    P.g.visible = o > 0.003;
    P.tiles.forEach((tl) => { tl.mat.opacity = 0.7 * o; tl.em.opacity = 0.8 * o; tl.mat.emissiveIntensity = 0.45 + useFlash * 2; });
    // label sits outside the halo
    const hh = haloHome(k); const rad = V(hh.x, hh.y, 0).normalize();
    P.tag.position.set(hh.x + rad.x * 1.2, hh.y + rad.y * 1.2, HALO_Z);
    P.tag.material.opacity = (t > 30 ? 1 : 0) * vis * haloVis * (flying ? 0 : 1);
  }
  for (let j = linkCount; j < 26; j++) lp.fill(0, j * 6, j * 6 + 6);
  linkGeo.attributes.position.needsUpdate = true;
  linkMat.opacity = linkCount ? 0.9 : 0;
  keyHalfTag[0].position.set(-1.75, KEY_CENTER.y - 1.75, 0); keyHalfTag[1].position.set(1.75, KEY_CENTER.y - 1.75, 0);
  const kt = win(t, 25.0, 29.0, 0.6, 0.5);
  keyHalfTag.forEach((s) => (s.material.opacity = kt));
  keyTitle.position.set(0, KEY_CENTER.y + 1.85, 0); keyTitle.material.opacity = kt;

  // montage beam: plate k → state at its AddRoundKey
  let bk = 0;
  for (let k = 2; k <= 14; k++) {
    const ta = ROUND_ADD_TIME(k); const s = Math.exp(-Math.pow((t - ta) / 0.16, 2));
    if (s > bk) { bk = s; const h = haloHome(k); beamK.geometry.attributes.position.array.set([h.x, h.y, h.z, 0, 0, 0]); }
  }
  beamK.geometry.attributes.position.needsUpdate = true; beamK.material.opacity = bk;

  // ── S-box
  const sVis = win(t, 45.4, 55.2, 0.9, 0.7);
  sbox.visible = sVis > 0.003;
  sboxMats.forEach((m) => (m.opacity = (m.userData.base ?? 1) * sVis));
  let anyHi = false;
  for (let i = 0; i < 16; i++) {
    const ts = SUB_TIME[i];
    const b = beams[i];
    const a = win(t, ts - 0.45, ts + 0.45, 0.15, 0.25);
    b.material.opacity = a * sVis;
    if (a > 0.003) {
      const inV = tr.round0[i];
      const cell = V(((inV & 15) - 7.5) * SB, (7.5 - (inV >> 4)) * SB, 0.1);
      sbox.localToWorld(cell);
      cubes[i].g.getWorldPosition(tmpV);
      tmpV2.copy(tmpV).lerp(cell, 0.5).add(V(0, 0.9, 0));
      b.geometry.attributes.position.array.set([tmpV.x, tmpV.y, tmpV.z, cell.x, cell.y, cell.z, tmpV.x, tmpV.y + 0.05, tmpV.z]);
      b.geometry.attributes.position.needsUpdate = true;
    }
  }
  for (let v = 0; v < 256; v++) {
    let hi = 0;
    for (let i = 0; i < 16; i++) if (tr.round0[i] === v) hi = Math.max(hi, win(t, SUB_TIME[i] - 0.35, SUB_TIME[i] + 0.7, 0.1, 0.4));
    byteColor(A.SBOX[v], tmpC).multiplyScalar(0.45 + hi * 2.2);
    sboxInst.setColorAt(v, tmpC);
  }
  sboxInst.instanceColor.needsUpdate = true;

  // ── ShiftRows tags
  rowTags.forEach((s, r) => { s.position.set(-2.55, (1.5 - r) * S, 0); s.material.opacity = win(t, 55.2, 62.8, 0.5, 0.5); });

  // ── MixColumns links (all four bytes of the active column feed each other)
  let mixO = 0; const mp = mixGeo.attributes.position.array;
  for (let c = 0; c < 4; c++) {
    const k = Math.sin(Math.PI * prog(t, MIX_COL_START[c], MIX_COL_START[c] + MIX_DUR));
    if (k > 0.01) {
      mixO = k; let n = 0;
      const P = [0, 1, 2, 3].map((r) => cubes[r + 4 * c].g.getWorldPosition(new THREE.Vector3()));
      for (let a = 0; a < 4; a++) for (let b = a + 1; b < 4; b++) { mp.set([P[a].x, P[a].y, P[a].z, P[b].x, P[b].y, P[b].z], n * 6); n++; }
    }
  }
  mixGeo.attributes.position.needsUpdate = true; mixLines.material.opacity = mixO;

  renderer.render(scene, camera);
}

// ───────────────────────── wiring ─────────────────────────
export function boot() {
  return startWorld({
    renderer, scene, camera, render, expose: { T },
    // Fonts may have arrived after the first labels were drawn: redraw them
    onFontsReady: () => {
      [...cubes, ...cubesB].forEach((cb) => cb.label && (cb.label.last = null));
      plates.forEach((p, k) => p.tiles.forEach((tl, i) => tl.label && ((tl.label.last = null), drawByte(tl.label, RK[k][i], "hex"))));
    },
  });
}

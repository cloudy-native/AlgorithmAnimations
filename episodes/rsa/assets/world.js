// RSA explainer: the 3D world.
// One persistent three.js scene; every frame is a pure function of film time t (seconds).
// Driven by the HyperFrames "hf-seek" event via startWorld(). Values come from window.RSA (assets/rsa.js).
import {
  THREE, MONO, SANS, prog, lerp, eio, eout, expo, win, V, mulberry32,
  createStage, addStarfield, addFloorGrid, textSprite, cameraRig, startWorld,
} from "../shared/js/three-kit.js";

const RSA = window.RSA, TOY = RSA.TOY;
const num = (b) => Number(b);
const N = num(TOY.n), NP = num(TOY.p), NQ = num(TOY.q);

// ───────────────────────── timing (seconds) ─────────────────────────
// Change a chapter's times here and in index.html / compositions/captions.html together.
export const T = {
  intro: 0, title: 9.2, primes: 14, phi: 25, keys: 36, enc: 47, dec: 59, why: 72, sig: 83, real: 93, outro: 110.6, end: 113.5,
};
export const ENC0 = 50.8, ENC_DT = 0.7;      // encryption: hop i starts at ENC0 + i·ENC_DT
export const DEC0 = 62.6, DEC_DT = 0.28;     // decryption: 15 hops
export const TRY0 = 22.0, TRY_DT = 0.11;     // factoring: trial divisor i shown at TRY0 + i·TRY_DT
export const CRT0 = 25.5, CRT_RATE = 55;     // chapter 2: number k lights at CRT0 + k / CRT_RATE
export const ORB0 = 72.6, ORB1 = 78.6;       // chapter 6: the orbit of m is drawn across [ORB0, ORB1]

const rand = mulberry32(0x0e5a);
const { renderer, scene, camera } = createStage({ fog: 0.016 });
const stars = addStarfield(scene, rand);
addFloorGrid(scene, { y: -8 });

// ───────────────────────── small builders (same family as the other episodes) ─────────────────────────
function haloTexture() {
  const cv = document.createElement("canvas"); cv.width = cv.height = 128;
  const ctx = cv.getContext("2d");
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(0.25, "rgba(255,255,255,0.55)"); g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; return tex;
}
const HALO = haloTexture();
const sphereGeo = new THREE.SphereGeometry(1, 24, 16);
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
function arc(A, B, color, lift = 1, radius = 0.03) {
  const mid = A.clone().lerp(B, 0.5); mid.z += lift * (0.5 + 0.22 * A.distanceTo(B));
  const curve = new THREE.QuadraticBezierCurve3(A, mid, B);
  const seg = 48, rad = 6;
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
const ring = (color, r, tube = 0.028) => { const m = new THREE.Mesh(new THREE.TorusGeometry(r, tube, 8, 72), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0, toneMapped: false, depthWrite: false })); m.visible = false; scene.add(m); return m; };
const setRing = (m, pos, o, s = 1) => { m.position.copy(pos); m.material.opacity = o; m.scale.setScalar(s); m.visible = o > 0.003; };

// ───────────────────────── padlock and key ─────────────────────────
function padlock(color = 0x22d3ee) {
  const g = new THREE.Group(); scene.add(g);
  const mats = [];
  const bodyMat = new THREE.MeshPhysicalMaterial({ color, emissive: color, emissiveIntensity: 0.18, metalness: 0.55, roughness: 0.28, clearcoat: 1, transparent: true, opacity: 0 }); mats.push([bodyMat, 1]);
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.7, 1.35, 0.62), bodyMat); g.add(body);
  const edge = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1.7, 1.35, 0.62)), new THREE.LineBasicMaterial({ color: 0xe0fbff, transparent: true, opacity: 0 })); g.add(edge); mats.push([edge.material, 0.6]);
  const holeMat = new THREE.MeshBasicMaterial({ color: 0x050a14, transparent: true, opacity: 0 }); mats.push([holeMat, 1]);
  const hole = new THREE.Mesh(new THREE.CircleGeometry(0.13, 24), holeMat); hole.position.set(0, 0.08, 0.312); g.add(hole);
  const slot = new THREE.Mesh(new THREE.PlaneGeometry(0.09, 0.32), holeMat); slot.position.set(0, -0.12, 0.312); g.add(slot);
  const shMat = new THREE.MeshPhysicalMaterial({ color: 0xcbd5e1, metalness: 0.9, roughness: 0.2, transparent: true, opacity: 0 }); mats.push([shMat, 1]);
  const shackle = new THREE.Group(); g.add(shackle);
  const top = new THREE.Mesh(new THREE.TorusGeometry(0.52, 0.11, 12, 32, Math.PI), shMat); top.position.y = 1.0; shackle.add(top);
  const legGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.6, 12);
  const l1 = new THREE.Mesh(legGeo, shMat); l1.position.set(-0.52, 0.7, 0); shackle.add(l1);
  const l2 = new THREE.Mesh(legGeo, shMat); l2.position.set(0.52, 0.7, 0); shackle.add(l2);
  return {
    g, shackle,
    set(pos, o, open = 0, s = 1, spin = 0) {
      g.visible = o > 0.003; g.position.copy(pos); g.scale.setScalar(Math.max(0.001, s)); g.rotation.y = spin;
      mats.forEach(([m, k]) => (m.opacity = o * k));
      shackle.position.y = 0.5 * open; shackle.rotation.y = open * 0.9; shackle.position.x = -0.52 * Math.sin(open * 0.9) * 0; // lift and swing
    },
  };
}
function keyMesh(color = 0xfbbf24) {
  const g = new THREE.Group(); scene.add(g);
  const mat = new THREE.MeshPhysicalMaterial({ color, emissive: color, emissiveIntensity: 0.25, metalness: 0.8, roughness: 0.25, clearcoat: 1, transparent: true, opacity: 0 });
  const bow = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.11, 12, 40), mat); bow.position.x = 0.95; g.add(bow);
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 1.5, 12), mat); shaft.rotation.z = Math.PI / 2; shaft.position.x = -0.15; g.add(shaft);
  const t1 = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.3, 0.1), mat); t1.position.set(-0.75, -0.17, 0); g.add(t1);
  const t2 = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.22, 0.1), mat); t2.position.set(-0.5, -0.13, 0); g.add(t2);
  return { g, set(pos, o, s = 1, roll = 0) { g.visible = o > 0.003; g.position.copy(pos); g.scale.setScalar(Math.max(0.001, s)); g.rotation.x = roll; mat.opacity = o; } };
}
const lock = padlock(0x22d3ee), key = keyMesh(0xfbbf24);
const msgCube = (() => {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xe0fbff, emissiveIntensity: 1.1, transparent: true, opacity: 0 });
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.42), mat); scene.add(m);
  return { m, set(pos, o, s = 1) { m.visible = o > 0.003; m.position.copy(pos); m.scale.setScalar(Math.max(0.001, s)); mat.opacity = o; m.rotation.set(0.5, 0.7, 0); } };
})();
const NCOPY = 10;
const copies = Array.from({ length: NCOPY }, (_, i) => {
  const a = (i / NCOPY) * Math.PI * 2 + 0.3;
  return { L: padlock(0x22d3ee), to: V(Math.cos(a) * 6.8, Math.sin(a) * 3.4 + 0.4, -1.5 - (i % 3)), t0: 3.7 + i * 0.12 };
});
const lockRing = ring(0x67e8f9, 1.4, 0.03);
// chapter 9 padding: small random cubes around the message
const pads = Array.from({ length: 14 }, (_, i) => {
  const mat = new THREE.MeshStandardMaterial({ color: 0x86efac, emissive: 0x22c55e, emissiveIntensity: 0.8, transparent: true, opacity: 0 });
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.16), mat); scene.add(m);
  const a = rand() * Math.PI * 2, r = 0.42 + rand() * 0.25;
  return { m, mat, off: V(Math.cos(a) * r, Math.sin(a) * r * 0.8, (rand() - 0.5) * 0.4), t0: 107.6 + i * 0.05 };
});

// ───────────────────────── chapters 1–2: the 61 × 53 grid of n = 3233 blocks ─────────────────────────
const GS = 0.115, GX0 = -0.9 - (GS * (NP - 1)) / 2, GY0 = 0.1 - (GS * (NQ - 1)) / 2;
const cellPos = (i, j) => V(GX0 + i * GS, GY0 + j * GS, 0);
const grid = (() => {
  const geo = new THREE.BoxGeometry(GS * 0.82, GS * 0.82, GS * 0.82);
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.5, roughness: 0.4, metalness: 0.1, transparent: true, opacity: 1, toneMapped: false });
  const mesh = new THREE.InstancedMesh(geo, mat, N); mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.frustumCulled = false; scene.add(mesh);
  const cloud = [], r2 = mulberry32(3233);
  for (let k = 0; k < N; k++) { const a = r2() * Math.PI * 2, rr = Math.sqrt(r2()), z = (r2() - 0.5) * 3; cloud.push(V(-0.9 + Math.cos(a) * rr * 3.9, -0.1 + Math.sin(a) * rr * 2.5, z)); }
  mesh.setColorAt(0, new THREE.Color()); // allocate instanceColor
  return { mesh, mat, cloud };
})();
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _c = new THREE.Color();
const C_P = new THREE.Color(0x22d3ee), C_Q = new THREE.Color(0xc084fc), C_N = new THREE.Color(0xfbbf24), C_BAD = new THREE.Color(0xff4d6d), C_PHI = new THREE.Color(0x86efac), C_HOT = new THREE.Color(0xffffff);
const C_FILL = new THREE.Color(0x3b5bdb);
// cell index of number k on the CRT grid: column k mod 61, row k mod 53
const crtCell = (k) => [k % NP, k % NQ];
const kAt = new Int32Array(NP * NQ); for (let k = 0; k < N; k++) { const [i, j] = crtCell(k); kAt[j * NP + i] = k; }

// ───────────────────────── chapters 4–7: the clock mod 3233 ─────────────────────────
const RC = V(0, -0.15, 0), RR = 3.0;
const ang = (v) => Math.PI / 2 - (2 * Math.PI * num(v)) / N;
const RP = (v, z = 0, r = RR) => V(RC.x + r * Math.cos(ang(v)), RC.y + r * Math.sin(ang(v)), z);
const dial = (() => {
  const g = new THREE.Group(); scene.add(g);
  const mat = new THREE.MeshBasicMaterial({ color: 0x3b82f6, transparent: true, opacity: 0, toneMapped: false, depthWrite: false });
  const tor = new THREE.Mesh(new THREE.TorusGeometry(RR, 0.02, 6, 200), mat); tor.position.copy(RC); g.add(tor);
  const arr = [];
  for (let v = 0; v < N; v += 100) { const a = ang(v), c = Math.cos(a), s = Math.sin(a), L = v % 500 === 0 ? 0.34 : 0.18; arr.push(RC.x + c * (RR - 0.1), RC.y + s * (RR - 0.1), 0, RC.x + c * (RR - 0.1 - L), RC.y + s * (RR - 0.1 - L), 0); }
  const tg = new THREE.BufferGeometry(); tg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(arr), 3));
  const tm = new THREE.LineBasicMaterial({ color: 0x64748b, transparent: true, opacity: 0 });
  g.add(new THREE.LineSegments(tg, tm));
  const disc = new THREE.Mesh(new THREE.CircleGeometry(RR + 0.8, 96), new THREE.MeshBasicMaterial({ color: 0x0b1530, transparent: true, opacity: 0, depthWrite: false }));
  disc.position.set(RC.x, RC.y, -0.05); g.add(disc);
  return { set(o) { g.visible = o > 0.003; mat.opacity = 0.6 * o; tm.opacity = 0.7 * o; disc.material.opacity = 0.35 * o; } };
})();
const chain = (tr, lift = 0.55) => tr.map((h) => ({ ...h, a: arc(RP(h.from, 0.03), RP(h.to, 0.03), h.op === "sq" ? 0x22d3ee : 0xfbbf24, lift, 0.028), m: marker(h.op === "sq" ? 0x22d3ee : 0xfbbf24, 0.1, 5) }));
const encHops = chain(TOY.enc.trace), decHops = chain(TOY.dec.trace, 0.45);
const mM = marker(0xffffff, 0.17, 6), mC = marker(0xff4d6d, 0.17, 6), mBack = marker(0x86efac, 0.2, 6);
const mRingM = ring(0x86efac, 0.42), mRingC = ring(0xff4d6d, 0.42);
// chapter 6: the orbit of m = 65 — 780 steps, then back to 65
const orbit = (() => {
  const pts = [...TOY.orbit, TOY.m].map((v) => RP(v, 0.02, RR - 0.06));
  const arr = new Float32Array(pts.length * 3); pts.forEach((p, i) => arr.set([p.x, p.y, p.z], i * 3));
  const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.BufferAttribute(arr, 3));
  const mat = new THREE.LineBasicMaterial({ color: 0x67e8f9, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
  const line = new THREE.Line(geo, mat); scene.add(line);
  return { line, geo, mat, n: pts.length, pts, head: marker(0x67e8f9, 0.11, 6) };
})();
// chapter 7: sign and verify
const signArc = arc(RP(TOY.sm, 0.03), RP(TOY.sig, 0.03), 0xfbbf24, 0.9, 0.035), verArc = arc(RP(TOY.sig, 0.03), RP(TOY.sm, 0.03), 0x86efac, -0.6, 0.035);
const mSm = marker(0xffffff, 0.16, 6), mSig = marker(0xfbbf24, 0.17, 6), sigRing = ring(0x86efac, 0.42);
// chapter 9: a 2048-bit n as a vast grid of points
const bigGrid = (() => {
  const nx = 170, ny = 96, pos = new Float32Array(nx * ny * 3), col = new Float32Array(nx * ny * 3), c = new THREE.Color(), r2 = mulberry32(2048);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i; pos.set([(i - nx / 2) * 0.075, (j - ny / 2) * 0.075, (r2() - 0.5) * 0.2], k * 3);
    c.setHSL(0.58 + 0.12 * r2(), 0.8, 0.55); col.set([c.r, c.g, c.b], k * 3);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  const m = new THREE.PointsMaterial({ size: 0.13, map: HALO, vertexColors: true, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
  const p = new THREE.Points(g, m); p.position.set(0, 0.4, -2); scene.add(p);
  return { p, m };
})();

// ───────────────────────── labels (built once fonts are ready) ─────────────────────────
const L = {};
function buildLabels() {
  const lab = (txt, color, pos, size = 0.38, font = SANS, weight = 800) => sprite(txt, { size, color, font, weight }, pos);
  L.lockPub = lab("public lock", "#a5f3fc", V(0, -1.35, 0.4), 0.34, MONO, 700);
  L.p = lab("p = 61", "#a5f3fc", V(-0.9, GY0 - 0.42, 0), 0.34, MONO, 700);
  L.q = lab("q = 53", "#e9d5ff", V(GX0 - 0.95, 0.1, 0), 0.34, MONO, 700);
  L.n = lab("n = 3233", "#fde68a", V(-0.9, 0.1, 0.3), 0.75, SANS, 900);
  L.nq = lab("3233 = ? × ?", "#fde68a", V(-0.9, 3.05, 1.6), 0.6, MONO, 700); L.nq.material.depthTest = false; L.nq.renderOrder = 20;
  L.phi = lab("φ(n) = 3120", "#bbf7d0", V(-0.9 + GS / 2, 0.1 + GS / 2, 0.3), 0.75, SANS, 900);
  L.keyPub = lab("(n, e) = (3233, 17)", "#a5f3fc", V(-3.4, -3.45, 0), 0.34, MONO, 700);
  L.keyPriv = lab("d = 2753", "#fde68a", V(3.4, -3.45, 0), 0.34, MONO, 700);
  L.r0 = lab("0", "#94a3b8", RP(0, 0.02, RR + 0.45), 0.28, MONO, 700);
  L.r1 = lab("1000", "#94a3b8", RP(1000, 0.02, RR + 0.6), 0.28, MONO, 700);
  L.r2 = lab("2000", "#94a3b8", RP(2000, 0.02, RR + 0.6), 0.28, MONO, 700);
  L.r3 = lab("3000", "#94a3b8", RP(3000, 0.02, RR + 0.6), 0.28, MONO, 700);
  L.modn = lab("mod 3233", "#a5f3fc", V(RC.x, RC.y - 0.45, 0.02), 0.34, MONO, 700);
  L.m = lab("m = 65", "#ffffff", RP(TOY.m, 0.05, RR + 0.62), 0.32, MONO, 700);
  L.c = lab("c = 2790", "#fecdd3", RP(TOY.c, 0.05, RR + 0.72), 0.32, MONO, 700);
  L.enc = TOY.enc.trace.map((h) => lab(String(h.to), h.op === "sq" ? "#a5f3fc" : "#fde68a", RP(h.to, 0.05, RR - 0.5), 0.28, MONO, 700));
  L.dec = TOY.dec.trace.map((h) => lab(String(h.to), h.op === "sq" ? "#a5f3fc" : "#fde68a", RP(h.to, 0.05, RR - 0.5), 0.28, MONO, 700));
  L.big = lab("65", "#bbf7d0", V(RC.x, RC.y + 0.2, 0.02), 1.3, SANS, 900);
  L.orb = lab("780 steps", "#a5f3fc", V(RC.x, RC.y + 0.1, 0.02), 0.5, MONO, 700);
  L.sm = lab("m = 123", "#ffffff", RP(TOY.sm, 0.05, RR + 0.65), 0.32, MONO, 700);
  L.sig = lab("s = 2746", "#fde68a", RP(TOY.sig, 0.05, RR + 0.7), 0.32, MONO, 700);
  L.signD = lab("^ d  (sign)", "#fde68a", V(RC.x, RC.y + 0.55, 0.5), 0.36, MONO, 700);
  L.verE = lab("^ e  (verify)", "#bbf7d0", V(RC.x, RC.y - 0.55, 0.5), 0.36, MONO, 700);
  L.bigN = lab("n: 2048 bits · find p and q?", "#a5f3fc", V(0, 0.4, 0.5), 0.5, MONO, 700);
  L.pad = lab("message + random padding", "#bbf7d0", V(0, -2.3, 0.4), 0.34, MONO, 700);
}

// ───────────────────────── camera ─────────────────────────
const LOOK = [0, 0.2, 0], GL = [-0.4, 0.1, 0], CL = [0, 0.1, 0];
const cameraAt = cameraRig(camera, [
  [0, [-3.5, 1.6, 9.5], [0, 0.4, 0]],
  [8.8, [2.0, 0.8, 11.0], [0, 0.4, 0]],
  [13.6, [0, 0.4, 16.2], GL],
  [24.8, [0.6, 0.2, 15.8], GL],
  [25.8, [0, 0.2, 16.2], GL],
  [35.6, [0.4, 0.2, 15.8], GL],
  [36.8, [0, 0.3, 14.6], [0, -0.3, 0]],
  [46.4, [0.4, 0.3, 14.2], [0, -0.3, 0]],
  [47.6, [0, 0.2, 14.4], CL],
  [58.6, [0.3, 0.2, 14.2], CL],
  [59.6, [0, 0.2, 14.4], CL],
  [71.6, [0.3, 0.2, 14.0], CL],
  [72.4, [0, 0.2, 14.4], CL],
  [92.6, [0.3, 0.2, 14.2], CL],
  [94.0, [0, 0.4, 16.0], [0, 0.4, 0]],
  [103.6, [0, 0.4, 16.0], [0, 0.4, 0]],
  [104.4, [0, 0.4, 13.0], [0, 0.4, 0]],
  [107.0, [0, 0.4, 11.0], [0, 0.2, 0]],
  [110.2, [0.4, 0.4, 10.4], [0, 0.0, 0]],
  [111.6, [0, 0.4, 16.8], [0, 1.2, 0]],
  [113.5, [0, 0.6, 17.6], [0, 1.4, 0]],
]);

// ───────────────────────── frame ─────────────────────────
const pulse = (t, at, len = 0.6) => (t >= at && t < at + len ? 1 - (t - at) / len : 0);
const pop = (t, at, d = 0.45) => expo(prog(t, at, at + d));
const after = (t, at) => (t >= at ? 1 : 0);
function runChain(hops, labels, t, t0, dt, o, trail = 0.3) {
  const d = Math.min(dt * 0.9, 0.55);
  hops.forEach((h, i) => {
    const s = t0 + i * dt, cur = t >= s && t < s + dt, last = i === hops.length - 1;
    h.a.set(eio(prog(t, s, s + d)), (cur ? 1 : trail) * o * after(t, s));
    h.m.set(o * after(t, s + d) * (cur || last ? 1 : 0.5), 1 + 0.8 * pulse(t, s + d, 0.4)); h.m.g.position.copy(RP(h.to, 0.05));
    fade(labels?.[i], o * (cur ? 1 : 0) * prog(t, s + d - 0.05, s + d + 0.1));
  });
}

function render(t) {
  cameraAt(t);
  stars.rotation.y = t * 0.004;
  const title = 1 - 0.55 * win(t, 9.3, 13.6, 0.4, 0.6);

  // ── intro: one lock, locked by anyone, opened by one key
  const lockIntro = win(t, 0.3, 13.6, 0.6, 0.8) * title;
  const keyPh = win(t, 36.2, 46.6, 0.6, 0.6);
  const lockEnd = win(t, 107.0, 110.8, 0.5, 0.5);
  const closeI = 1 - eout(prog(t, 2.3, 2.6)), openI = eout(prog(t, 8.1, 8.6));
  let lockOpen = Math.max(t < 8.1 ? closeI : openI, 0), lockPos = V(0, 0.1, 0), lockS = 1, lockO = lockIntro;
  if (t >= 30) { lockPos = V(-3.4, -1.9, 0); lockO = keyPh; lockOpen = 0; }
  if (t >= 100) { lockPos = V(0, -0.1, 0); lockO = lockEnd; lockOpen = 1 - eout(prog(t, 108.7, 109.0)); }
  lock.set(lockPos, lockO, lockOpen, lockS * (1 + 0.06 * pulse(t, 2.6) + 0.06 * pulse(t, 109.0)), t >= 30 && t < 100 ? Math.sin(t * 0.6) * 0.25 : 0);
  fade(L.lockPub, win(t, 3.0, 8.0, 0.4, 0.4) * title);
  setRing(lockRing, V(0, 0.2, 0.2), win(t, 2.6, 3.6, 0.05, 0.6) * title, 1 + 0.7 * eout(prog(t, 2.6, 3.6)));
  // the message drops in, and later rises out
  const mIn = eio(prog(t, 1.4, 2.2)), mOut = eout(prog(t, 8.4, 9.2));
  const mPos = V(0, lerp(2.6, 0.1, mIn) + 1.9 * mOut, 0.45);
  msgCube.set(t < 100 ? mPos : V(0, lerp(1.8, -0.1, eio(prog(t, 107.2, 108.0))), 0.45), t < 100 ? win(t, 1.2, 9.6, 0.3, 0.5) * title * (t < 2.3 || t > 8.3 ? 1 : 0.35) : lockEnd, 1);
  pads.forEach((pd) => { const o = pop(t, pd.t0) * lockEnd; pd.mat.opacity = o; pd.m.visible = o > 0.003; pd.m.position.copy(V(0, lerp(1.8, -0.1, eio(prog(t, 107.2, 108.0))), 0.45).add(pd.off)); pd.m.rotation.set(t, t * 0.7, 0); });
  fade(L.pad, win(t, 107.6, 110.6, 0.4, 0.4));
  // copies of the open lock fly out to the world
  copies.forEach((c) => {
    const u = eout(prog(t, c.t0, c.t0 + 1.4));
    c.L.set(V(0, 0.1, 0).lerp(c.to, u), win(t, c.t0, 9.6, 0.3, 0.6) * title * 0.8, 1, 0.42 * (0.5 + 0.5 * u), t * 0.5);
  });
  // the key: intro (6.6 → 8.1) and chapter 3
  let kPos = V(lerp(5.5, 1.75, eio(prog(t, 6.6, 7.8))), 0.15, 0.32), kO = win(t, 6.5, 9.6, 0.4, 0.6) * title, kRoll = eio(prog(t, 7.8, 8.2)) * Math.PI / 2;
  if (t >= 30) { kPos = V(3.4, -1.9, 0); kO = keyPh; kRoll = 0; }
  key.set(kPos, kO, 1, kRoll + (t >= 30 ? Math.sin(t * 0.7) * 0.3 : 0));
  fade(L.keyPub, win(t, 36.6, 46.6, 0.4, 0.5)); fade(L.keyPriv, win(t, 43.4, 46.6, 0.4, 0.5));

  // ── chapters 1–2: the grid
  const gOut = 1 - prog(t, 35.4, 36.2);
  const scat = eio(prog(t, 21.0, 22.0)) * (1 - eio(prog(t, 23.9, 24.8)));
  const crtK = (t - CRT0) * CRT_RATE;
  const bad = prog(t, 28.8, 29.4), drop = eio(prog(t, 30.4, 31.6));
  let anyVisible = false;
  for (let j = 0; j < NQ; j++) for (let i = 0; i < NP; i++) {
    const idx = j * NP + i;
    let s = 0, col = _c.copy(C_FILL);
    const edgeP = j === 0, edgeQ = i === 0;
    if (edgeP) { s = pop(t, 14.4 + i * 0.018); col.copy(C_P); }
    if (edgeQ) { s = Math.max(s, pop(t, 15.6 + j * 0.02)); col.copy(edgeP ? C_N : C_Q); }
    if (!edgeP && !edgeQ) { s = pop(t, 17.8 + ((i + j) / (NP + NQ)) * 2.0, 0.35); col.lerpColors(C_FILL, C_N, 0.25 + 0.35 * (i / NP)); }
    // chapter 2: each number k sits at (k mod 61, k mod 53)
    const k = kAt[idx];
    if (t >= 25 && t < 36.2) {
      col.copy(C_FILL).lerp(C_N, 0.15);
      if (t < 28.8) { const age = crtK - k; if (age >= 0 && age < 18) col.lerp(C_HOT, 1 - age / 18); else if (age >= 18) col.lerp(C_P, 0.35); }
      if (edgeP || edgeQ) col.lerp(C_BAD, bad);
      else col.lerp(C_PHI, 0.55 * win(t, 32.0, 35.8, 0.4, 0.6) * (0.75 + 0.25 * Math.sin(t * 4 + i * 0.3 + j * 0.2)));
    }
    let p = cellPos(i, j);
    if (scat > 0) p = p.clone().lerp(grid.cloud[idx], scat);
    if ((edgeP || edgeQ) && drop > 0) { p = p.clone(); p.y -= drop * 3.0; p.z += drop * 1.5; s *= 1 - drop; }
    s *= gOut * after(t, 14.2);
    if (s > 0.001) anyVisible = true;
    _s.setScalar(Math.max(0.0001, s)); _m.compose(p, _q, _s);
    grid.mesh.setMatrixAt(idx, _m); grid.mesh.setColorAt(idx, col);
  }
  grid.mesh.instanceMatrix.needsUpdate = true; grid.mesh.instanceColor.needsUpdate = true; grid.mesh.visible = anyVisible;
  fade(L.p, win(t, 14.6, 20.8, 0.3, 0.4)); fade(L.q, win(t, 15.8, 20.8, 0.3, 0.4));
  fade(L.n, win(t, 19.6, 20.9, 0.3, 0.3)); fade(L.nq, win(t, 21.6, 23.9, 0.3, 0.4));
  fade(L.phi, win(t, 32.2, 35.6, 0.4, 0.5));

  // ── chapters 4–7: the clock mod 3233
  const dialO = win(t, 47.2, 92.8, 0.8, 0.8);
  dial.set(dialO);
  [L.r0, L.r1, L.r2, L.r3].forEach((s) => fade(s, dialO * 0.9)); fade(L.modn, win(t, 47.6, 72.0, 0.5, 0.5));
  // encrypt: m → c
  const encO = 1 - prog(t, 58.6, 59.2);
  runChain(encHops, L.enc, t, ENC0, ENC_DT, encO);
  const cAt = ENC0 + 4 * ENC_DT + 0.55;
  mM.set(win(t, 47.6, 59.0, 0.4, 0.4), 1 + 0.5 * pulse(t, 47.6)); mM.g.position.copy(RP(TOY.m, 0.06));
  fade(L.m, win(t, 47.8, 58.8, 0.4, 0.4));
  mC.set(pop(t, cAt) * (1 - prog(t, 66.8, 67.4)), 1 + 1.0 * pulse(t, cAt, 0.8)); mC.g.position.copy(RP(TOY.c, 0.07));
  setRing(mRingC, RP(TOY.c, 0.07), win(t, cAt, cAt + 1.4, 0.05, 0.6), 1 + 1.2 * eout(prog(t, cAt, cAt + 1.4)));
  fade(L.c, win(t, cAt, 66.6, 0.3, 0.4));
  // decrypt: c → m
  const decO = 1 - prog(t, 71.4, 72.0);
  runChain(decHops, L.dec, t, DEC0, DEC_DT, decO, 0.22);
  const backAt = DEC0 + 14 * DEC_DT + 0.25;
  mBack.set(pop(t, backAt) * (1 - prog(t, 82.6, 83.2)), 1 + 1.2 * pulse(t, backAt, 0.9)); mBack.g.position.copy(RP(TOY.m, 0.08));
  setRing(mRingM, RP(TOY.m, 0.08), win(t, backAt, 71.8, 0.05, 0.5) * (1 - 0.4 * prog(t, backAt, backAt + 1)), 1 + 1.0 * eout(prog(t, backAt, backAt + 1)));
  fade(L.big, win(t, backAt + 0.3, 71.6, 0.3, 0.4));
  // why: the orbit of 65 closes after 780 steps
  const oP = prog(t, ORB0, ORB1);
  orbit.geo.setDrawRange(0, Math.max(0, Math.round(oP * orbit.n)));
  orbit.mat.opacity = 0.32 * win(t, ORB0, 82.8, 0.2, 0.6); orbit.line.visible = orbit.mat.opacity > 0.003;
  const hi = Math.min(orbit.n - 1, Math.round(oP * (orbit.n - 1)));
  orbit.head.set(win(t, ORB0, ORB1 + 0.2, 0.1, 0.2)); orbit.head.g.position.copy(orbit.pts[hi]);
  fade(L.orb, win(t, ORB1 + 0.1, 82.6, 0.3, 0.4));
  // sign and verify
  const sgO = 1 - prog(t, 92.4, 92.9);
  mSm.set(win(t, 83.3, 92.8, 0.4, 0.4), 1 + 0.5 * pulse(t, 83.4) + 1.0 * pulse(t, 88.3, 0.8)); mSm.g.position.copy(RP(TOY.sm, 0.06)); fade(L.sm, win(t, 83.4, 92.6, 0.3, 0.4));
  signArc.set(eio(prog(t, 84.0, 85.4)), sgO * after(t, 84.0));
  mSig.set(pop(t, 85.4) * sgO, 1 + 0.8 * pulse(t, 85.4)); mSig.g.position.copy(RP(TOY.sig, 0.06)); fade(L.sig, prog(t, 85.5, 85.9) * sgO);
  fade(L.signD, win(t, 84.4, 92.6, 0.3, 0.4));
  verArc.set(eio(prog(t, 87.0, 88.3)), sgO * after(t, 87.0));
  fade(L.verE, win(t, 87.4, 92.6, 0.3, 0.4));
  setRing(sigRing, RP(TOY.sm, 0.07), win(t, 88.3, 92.6, 0.05, 0.4) * (1 - 0.4 * prog(t, 88.3, 89.3)), 1 + 1.0 * eout(prog(t, 88.3, 89.3)));

  // ── chapter 9: factoring a real n
  const bg = win(t, 104.0, 107.4, 0.6, 0.6);
  bigGrid.m.opacity = 0.55 * bg; bigGrid.p.visible = bg > 0.003; bigGrid.p.rotation.y = Math.sin(t * 0.3) * 0.15;
  fade(L.bigN, win(t, 104.4, 107.2, 0.4, 0.4));

  renderer.render(scene, camera);
}

// ───────────────────────── wiring ─────────────────────────
export function boot() {
  return startWorld({ renderer, scene, camera, render, expose: { T, RSA }, onFontsReady: buildLabels });
}

// Shared three.js kit for episodes.
// Import from an episode's assets/world.js:
//   import { THREE, createStage, ... } from "../shared/js/three-kit.js";
// Rule for every helper here: deterministic. No Date.now(), no Math.random(); use mulberry32(seed).
import * as THREE from "../lib/three.module.js";
export { THREE };

export const W = 1920, H = 1080;
export const MONO = '"JetBrains Mono", "IBM Plex Mono", monospace';
export const SANS = 'Inter, "Helvetica Neue", Arial, sans-serif';

// ───────────────────────── timing / easing ─────────────────────────
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const prog = (t, a, b) => clamp((t - a) / (b - a));           // 0→1 across [a, b]
export const lerp = (a, b, p) => a + (b - a) * p;
export const eio = (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2); // cubic in-out
export const eout = (p) => 1 - Math.pow(1 - p, 3);
export const expo = (p) => (p >= 1 ? 1 : 1 - Math.pow(2, -10 * p));
export const bump = (t, a, b) => Math.sin(Math.PI * prog(t, a, b));   // 0→1→0
export const win = (t, a, b, fi = 0.5, fo = 0.5) => Math.min(prog(t, a, a + fi), 1 - prog(t, b - fo, b)); // fade window
export const V = (x, y, z) => new THREE.Vector3(x, y, z);

export function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Value events: [{t, ...}] sorted by t. The value at t is the latest event at or before t.
export function valueAt(list, t) { let e = list[0]; for (const x of list) { if (x.t <= t) e = x; else break; } return e; }
export function lastEventTime(list, t) { let e = -99; for (const x of list) { if (x.t <= t) e = x.t; else break; } return e; }

// ───────────────────────── colour ─────────────────────────
// Default cool-to-hot ramp.
export const PALETTE = [0x22d3ee, 0x3b82f6, 0x8b5cf6, 0xd946ef, 0xf43f5e, 0xf59e0b, 0x84cc16, 0x10b981];
// u in [0,1) → colour along a looping ramp, so equal values always share a colour.
export function rampColor(u, out = new THREE.Color(), palette = PALETTE) {
  const x = u * palette.length;
  const i = Math.floor(x), f = x - i;
  const c1 = new THREE.Color(palette[i % palette.length]);
  const c2 = new THREE.Color(palette[(i + 1) % palette.length]);
  return out.copy(c1).lerp(c2, f);
}
export const byteColor = (v, out = new THREE.Color()) => rampColor(v / 256, out);

// ───────────────────────── geometry ─────────────────────────
// Polyline path, parameter 0..1 by arc length.
export function pathFn(pts) {
  const segs = []; let total = 0;
  for (let i = 0; i < pts.length - 1; i++) { const d = pts[i].distanceTo(pts[i + 1]); segs.push(d); total += d; }
  return (u) => {
    let d = clamp(u) * total;
    for (let i = 0; i < segs.length; i++) {
      if (d <= segs[i] || i === segs.length - 1) return pts[i].clone().lerp(pts[i + 1], clamp(d / segs[i]));
      d -= segs[i];
    }
  };
}
export const unitBox = new THREE.BoxGeometry(1, 1, 1);
export const unitEdges = new THREE.EdgesGeometry(unitBox);

// ───────────────────────── stage: renderer, scene, camera, lights ─────────────────────────
export function createStage({
  canvas = document.getElementById("gl"), ground = 0x04060c, fog = 0.028, fov = 40, exposure = 1.05, lights = true,
} = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(W, H, false);
  renderer.setClearColor(ground, 1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = exposure;
  const scene = new THREE.Scene();
  if (fog) scene.fog = new THREE.FogExp2(ground, fog);
  const camera = new THREE.PerspectiveCamera(fov, W / H, 0.1, 200);
  if (lights) addStudioLights(scene);
  return { renderer, scene, camera };
}

// Cool ambient, warm key, cyan rim, violet under-fill.
export function addStudioLights(scene) {
  scene.add(new THREE.AmbientLight(0x8fa6ff, 0.55));
  const key = new THREE.DirectionalLight(0xffe2c4, 2.2); key.position.set(5, 7, 9); scene.add(key);
  const rim = new THREE.DirectionalLight(0x6ad7ff, 1.6); rim.position.set(-8, 3, -6); scene.add(rim);
  const fill = new THREE.PointLight(0x8b5cf6, 30, 30, 2); fill.position.set(0, -4, 6); scene.add(fill);
  return { key, rim, fill };
}

// Starfield shell. Rotate stars.rotation.y slowly in render(t) for life.
export function addStarfield(scene, rand, { n = 1400, color = 0x9fb4ff, size = 0.16, opacity = 0.7 } = {}) {
  const pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const r = 40 + rand() * 60, th = rand() * Math.PI * 2, ph = Math.acos(2 * rand() - 1);
    pos[3 * i] = r * Math.sin(ph) * Math.cos(th); pos[3 * i + 1] = r * Math.cos(ph) * 0.6; pos[3 * i + 2] = r * Math.sin(ph) * Math.sin(th);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  const stars = new THREE.Points(g, new THREE.PointsMaterial({ color, size, transparent: true, opacity, fog: false }));
  scene.add(stars);
  return stars;
}

// Faint floor grid for depth.
export function addFloorGrid(scene, { y = -11, size = 80, divisions = 80, c1 = 0x1b2a4a, c2 = 0x0e1830, opacity = 0.35 } = {}) {
  const floor = new THREE.GridHelper(size, divisions, c1, c2);
  floor.position.y = y; floor.material.transparent = true; floor.material.opacity = opacity;
  scene.add(floor);
  return floor;
}

// ───────────────────────── text ─────────────────────────
// A plane backed by a canvas you redraw (e.g. a changing byte). Set L.tex.needsUpdate after drawing.
export function labelPlane({ w = 1, h = 1, px = 256 } = {}) {
  const cv = document.createElement("canvas");
  cv.width = px; cv.height = Math.round((px * h) / w);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false, fog: false });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  return { mesh, cv, ctx: cv.getContext("2d"), tex, mat, last: null };
}
// Redraw a labelPlane only when `key` changes. draw(ctx, size) paints the canvas.
export function drawLabel(L, key, draw) {
  if (L.last === key) return;
  L.last = key;
  L.ctx.clearRect(0, 0, L.cv.width, L.cv.height);
  L.ctx.textAlign = "center"; L.ctx.textBaseline = "middle";
  draw(L.ctx, L.cv.width);
  L.tex.needsUpdate = true;
}
// Static one-line text billboard.
export function textSprite(text, { size = 0.5, color = "#e5edff", font = MONO, weight = 600, align = "center" } = {}) {
  const px = 64;
  const tmp = document.createElement("canvas").getContext("2d");
  tmp.font = `${weight} ${px}px ${font}`;
  const tw = Math.ceil(tmp.measureText(text).width) + px * 0.6;
  const cv = document.createElement("canvas"); cv.width = tw; cv.height = px * 1.5;
  const ctx = cv.getContext("2d");
  ctx.font = `${weight} ${px}px ${font}`; ctx.fillStyle = color;
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText(text, tw / 2, cv.height / 2);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false, fog: false });
  const h = size, w = (size * tw) / cv.height;
  const geo = new THREE.PlaneGeometry(w, h);
  if (align === "left") geo.translate(w / 2, 0, 0);
  if (align === "right") geo.translate(-w / 2, 0, 0);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 10;
  return mesh;
}

// ───────────────────────── glass cube (the signature "data cell") ─────────────────────────
// Clear glass shell + bright edges + glowing core + optional face label.
export function makeGlassCube(size, shellColor, withLabel = true, labelPx = 192) {
  const g = new THREE.Group();
  const shellMat = new THREE.MeshPhysicalMaterial({ color: shellColor, transparent: true, opacity: 0.16, roughness: 0.25, metalness: 0.0, clearcoat: 1, depthWrite: false, side: THREE.DoubleSide });
  const shell = new THREE.Mesh(unitBox, shellMat); shell.scale.setScalar(size); g.add(shell);
  const edgeMat = new THREE.LineBasicMaterial({ color: shellColor, transparent: true, opacity: 0.9 });
  const edges = new THREE.LineSegments(unitEdges, edgeMat); edges.scale.setScalar(size); g.add(edges);
  const coreMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.6, roughness: 0.35, transparent: true, opacity: 0.95 });
  const core = new THREE.Mesh(unitBox, coreMat); core.scale.setScalar(size * 0.3); core.position.z = -size * 0.3; g.add(core);
  let label = null;
  if (withLabel) {
    label = labelPlane({ w: size * 0.92, h: size * 0.92, px: labelPx });
    label.mesh.position.z = size * 0.5 + 0.005; label.mesh.renderOrder = 5; g.add(label.mesh);
  }
  return { g, shell, edges, core, label, shellMat, edgeMat, coreMat, size };
}
// Per-frame look: core colour, fade (0..1), flash (0..1 pulse on change), optional edge colour.
export function setGlassLook(cb, color, fade, flash = 0, edgeColor = null) {
  cb.coreMat.color.copy(color); cb.coreMat.emissive.copy(color);
  cb.coreMat.emissiveIntensity = 0.55 + flash * 2.5;
  cb.coreMat.opacity = 0.6 * fade;
  cb.shellMat.opacity = (0.14 + flash * 0.25) * fade;
  cb.edgeMat.opacity = (0.75 + flash * 0.25) * fade;
  if (edgeColor) cb.edgeMat.color.set(edgeColor);
  if (cb.label) cb.label.mat.opacity = fade;
  cb.g.visible = fade > 0.002;
}

// ───────────────────────── camera rig ─────────────────────────
// keys: [[t, [px,py,pz], [lx,ly,lz]], ...] sorted by t. Eased in-out between keys,
// plus a slow deterministic drift so held shots stay alive.
export function cameraRig(camera, keys, { drift = 1 } = {}) {
  const camPos = new THREE.Vector3(), camLook = new THREE.Vector3();
  return function cameraAt(t) {
    let i = 0; while (i < keys.length - 1 && keys[i + 1][0] <= t) i++;
    const a = keys[i], b = keys[Math.min(i + 1, keys.length - 1)];
    const p = b[0] > a[0] ? eio(prog(t, a[0], b[0])) : 0;
    camPos.set(lerp(a[1][0], b[1][0], p), lerp(a[1][1], b[1][1], p), lerp(a[1][2], b[1][2], p));
    camLook.set(lerp(a[2][0], b[2][0], p), lerp(a[2][1], b[2][1], p), lerp(a[2][2], b[2][2], p));
    camPos.x += Math.sin(t * 0.21) * 0.12 * drift; camPos.y += Math.sin(t * 0.17 + 1.3) * 0.08 * drift;
    camera.position.copy(camPos); camera.lookAt(camLook);
  };
}

// ───────────────────────── wiring ─────────────────────────
// Connects render(t) to HyperFrames seeking. Waits for fonts (canvas text needs them),
// lets the episode redraw labels, precompiles shaders, then draws frame 0.
export async function startWorld({ renderer, scene, camera, render, fonts = [`700 64px ${MONO}`, `700 64px ${SANS}`, `800 64px ${SANS}`], onFontsReady, expose }) {
  try { await Promise.all(fonts.map((f) => document.fonts.load(f))); } catch (e) {}
  if (onFontsReady) onFontsReady();
  let lastT = -1;
  const draw = (t) => { if (t === lastT) return; lastT = t; render(t); };
  // hf-seek carries film time; worlds are authored in design time (voiceover retiming: HFKit.toDesign)
  const toDesign = (t) => (window.HFKit && window.HFKit.toDesign ? window.HFKit.toDesign(t) : t);
  window.addEventListener("hf-seek", (e) => draw(toDesign(e.detail.time)));
  window.__world = { render: draw, ...(expose || {}) };
  await renderer.compileAsync(scene, camera);
  render(0);
}

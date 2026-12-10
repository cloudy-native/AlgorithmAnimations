// __TITLE__: the 3D world.
// One persistent three.js scene; every frame is a pure function of film time t (seconds).
// Driven by the HyperFrames "hf-seek" event via startWorld(). Shared helpers: shared/js/three-kit.js.
import {
  THREE, prog, eio, win, V, mulberry32, byteColor, createStage, addStarfield, addFloorGrid,
  textSprite, makeGlassCube, setGlassLook, drawLabel, MONO, cameraRig, startWorld,
} from "../shared/js/three-kit.js";

// ───────────────────────── timing (seconds) ─────────────────────────
// Keep in step with index.html clips and compositions/captions.html LINES.
export const T = { intro: 0, title: 4, ch1: 8.4, outro: 15, end: 20 };

const rand = mulberry32(0x5eed);
const { renderer, scene, camera } = createStage();
const stars = addStarfield(scene, rand);
addFloorGrid(scene);

// ───────────────────────── demo: a 4 × 4 grid of glass cells ─────────────────────────
// Replace with the algorithm's own objects.
const S = 1.15;
const cells = [];
for (let i = 0; i < 16; i++) {
  const cb = makeGlassCube(0.92, 0x7dd3fc);
  cb.g.position.copy(V((i % 4 - 1.5) * S, (1.5 - Math.floor(i / 4)) * S, 0));
  scene.add(cb.g);
  cells.push(cb);
}
const value = (i) => (i * 37 + 11) & 255;
const tag = textSprite("REPLACE ME", { size: 0.34, color: "#bae6fd" }); tag.position.set(0, 2.75, 0); scene.add(tag);

// ───────────────────────── camera ─────────────────────────
// [t, [position], [look-at]]
const cameraAt = cameraRig(camera, [
  [0, [-4, 2.2, 14], [0, 0, 0]],
  [4, [0, 0.4, 10], [0, 0, 0]],
  [15, [1.5, 0.8, 9], [0, 0, 0]],
  [20, [0, 1.2, 12], [0, 0, 0]],
]);

// ───────────────────────── frame ─────────────────────────
const col = new THREE.Color();
function render(t) {
  cameraAt(t);
  stars.rotation.y = t * 0.004;
  cells.forEach((cb, i) => {
    const pop = eio(prog(t, 0.5 + i * 0.08, 1.3 + i * 0.08)) * (1 - 0.8 * prog(t, 14.4, 15.2)); // dim under the finale
    cb.g.scale.setScalar(pop);
    const v = value(i);
    drawLabel(cb.label, v, (ctx, s) => {
      ctx.fillStyle = "#ffffff";
      ctx.font = `700 ${s * 0.42}px ${MONO}`;
      ctx.fillText(v.toString(16).toUpperCase().padStart(2, "0"), s / 2, s * 0.5);
    });
    setGlassLook(cb, byteColor(v, col), pop, 0);
  });
  tag.material.opacity = win(t, 8.4, 14.4);
  renderer.render(scene, camera);
}

export function boot() {
  return startWorld({
    renderer, scene, camera, render, expose: { T },
    onFontsReady: () => cells.forEach((cb) => (cb.label.last = null)),
  });
}

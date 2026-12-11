#!/usr/bin/env node
// Copy the repo's shared/ into each episode's shared/ (gitignored).
// HyperFrames serves only real files inside the project folder: no "../" paths, no symlinks.
//   node scripts/sync-shared.mjs                 # every episode
//   node scripts/sync-shared.mjs episodes/aes-256  # one episode (any extra args are ignored)
//   node scripts/sync-shared.mjs --watch         # keep copying while you edit shared/
import { cpSync, existsSync, lstatSync, readdirSync, rmSync, watch } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const src = join(root, "shared");
const args = process.argv.slice(2);
const watchMode = args.includes("--watch");

const named = args.filter((a) => !a.startsWith("-")).map((a) => resolve(a)).filter((p) => p.startsWith(join(root, "episodes") + "/") && existsSync(join(p, "index.html")));
const all = readdirSync(join(root, "episodes")).map((d) => join(root, "episodes", d)).filter((p) => existsSync(join(p, "index.html")));
const targets = named.length ? named : all;

function sync() {
  for (const ep of targets) {
    const dest = join(ep, "shared");
    if (existsSync(dest) || isLink(dest)) rmSync(dest, { recursive: true, force: true });
    cpSync(src, dest, { recursive: true });
  }
  console.log(`[sync-shared] shared/ → ${targets.map((t) => "episodes/" + basename(t)).join(", ")}`);
}
function isLink(p) { try { return lstatSync(p).isSymbolicLink(); } catch { return false; } }

sync();
if (watchMode) {
  let timer = null;
  watch(src, { recursive: true }, () => { clearTimeout(timer); timer = setTimeout(sync, 150); });
  console.log("[sync-shared] watching shared/ (Ctrl+C to stop)");
}

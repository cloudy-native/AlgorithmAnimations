#!/usr/bin/env node
// Scaffold a new episode from templates/episode.
//   npm run new -- <slug> "<Title>"
//   e.g. npm run new -- dijkstra "Dijkstra's shortest path"
import { cpSync, existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const [slug, ...titleParts] = process.argv.slice(2);
const title = titleParts.join(" ") || slug;

if (!slug || !/^[a-z0-9][a-z0-9-]*$/.test(slug)) {
  console.error('Usage: npm run new -- <slug> "<Title>"   (slug: lowercase letters, digits, dashes)');
  process.exit(1);
}
const dest = join(root, "episodes", slug);
if (existsSync(dest)) {
  console.error(`episodes/${slug} already exists`);
  process.exit(1);
}

cpSync(join(root, "templates", "episode"), dest, { recursive: true });

const TEXT = /\.(html|js|json|md|css)$/;
const fill = (dir) => {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) fill(p);
    else if (TEXT.test(name)) {
      const s = readFileSync(p, "utf8");
      const out = s.replaceAll("__SLUG__", slug).replaceAll("__TITLE__", title).replaceAll("__CREATED__", new Date().toISOString());
      if (out !== s) writeFileSync(p, out);
    }
  }
};
fill(dest);

// HyperFrames serves only real files inside the episode folder, so copy shared/ in (gitignored).
execFileSync(process.execPath, [join(root, "scripts", "sync-shared.mjs"), dest], { stdio: "inherit" });

console.log(`Created episodes/${slug}
  npm run preview -- episodes/${slug}
  npm run check -- episodes/${slug}`);

// Prints gzipped First Load JS per page from `.next/build-manifest.json` (Next 16 removed the
// size column from `next build`).
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

const nextDir = fileURLToPath(new URL("../.next", import.meta.url));
const manifestPath = join(nextDir, "build-manifest.json");

if (!existsSync(manifestPath)) {
  console.error("Missing .next/build-manifest.json. Run `npm run build -w apps/web` first.");
  process.exit(1);
}

const { pages } = JSON.parse(readFileSync(manifestPath, "utf8"));
const sizes = new Map();
const gzipSize = (file) => {
  if (!sizes.has(file)) sizes.set(file, gzipSync(readFileSync(join(nextDir, file))).length);
  return sizes.get(file);
};
const totalKb = (files) =>
  (files.filter((f) => f.endsWith(".js")).reduce((sum, f) => sum + gzipSize(f), 0) / 1000).toFixed(
    1,
  );

const shared = pages["/_app"] ?? [];
const rows = [["/_app (shared)", totalKb(shared)]];
for (const route of Object.keys(pages).sort()) {
  if (route === "/_app" || route === "/_error") continue;
  rows.push([route, totalKb([...new Set([...shared, ...pages[route]])])]);
}

const width = Math.max(...rows.map(([route]) => route.length));
for (const [route, kb] of rows) {
  console.log(`${route.padEnd(width + 2)}${kb.padStart(6)} kB`);
}

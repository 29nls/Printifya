// ponytail: pastikan jspdf/pdf-lib hanya dimuat lewat chunk dinamis (bukan eager di entry).
// Jalankan: npm run build && node smoke.mjs
import { readFileSync, readdirSync } from "node:fs";

const html = readFileSync("dist/index.html", "utf8");
const assets = readdirSync("dist/assets");
const eager = new Set();
const preload = new Set();
for (const m of html.matchAll(/(?:src|href)="\/assets\/([^"]+)"|<link rel="modulepreload"[^>]*href="\/assets\/([^"]+)"/g)) {
  if (m[1]) eager.add(m[1]);
  if (m[2]) preload.add(m[2]);
}
const vendor = assets.filter((f) => f.includes("vendor-jspdf") || f.includes("vendor-pdf-lib"));
const bocor = vendor.filter((f) => eager.has(f) || preload.has(f));
console.log(`aset entry: ${eager.size}, preload: ${preload.size}, vendor pdf: ${vendor.length}, bocor: ${bocor.join(", ") || "tidak ada"}`);
process.exitCode = bocor.length ? 1 : 0;

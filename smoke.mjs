// ponytail: pastikan jspdf/pdf-lib hanya dimuat lewat chunk dinamis (bukan eager di entry).
// Jalankan: npm run build && node smoke.mjs
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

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

// PWA shell: manifest + service worker + ikon harus ikut tersalin ke dist dan
// dirujuk dari HTML. Tanpa cek ini, `public/` yang kosong lagi lolos build.
const pwaFiles = [
  "manifest.webmanifest",
  "sw.js",
  "icon-192.png",
  "icon-512.png",
  "icon-maskable-512.png",
  "apple-touch-icon.png",
];
const missing = pwaFiles.filter((f) => !existsSync(join("dist", f)));
const unlinked = [
  !html.includes('rel="manifest"'),
  !html.includes('name="theme-color"'),
  !html.includes('rel="apple-touch-icon"'),
].filter(Boolean).length;
console.log(`PWA: file hilang: ${missing.join(", ") || "tidak ada"}, tag hilang: ${unlinked}`);
if (missing.length || unlinked) process.exitCode = 1;

// Aset MediaPipe (offline): WASM + model BlazeFace harus tersalin ke dist
// agar deteksi wajah ML jalan tanpa CDN. vendor-mediapipe chunk harus lazy
// (tidak di-preload di entry).
const mpFiles = [
  "mediapipe/wasm/vision_wasm_internal.js",
  "mediapipe/wasm/vision_wasm_internal.wasm",
  "mediapipe/blaze_face_short_range.tflite",
];
const mpMissing = mpFiles.filter((f) => !existsSync(join("dist", f)));
const mpLeak = readdirSync("dist/assets").filter((f) => f.includes("vendor-mediapipe") && (eager.has(f) || preload.has(f)));
console.log(`MediaPipe: file hilang: ${mpMissing.join(", ") || "tidak ada"}, bocor entry: ${mpLeak.join(", ") || "tidak ada"}`);
if (mpMissing.length || mpLeak.length) process.exitCode = 1;

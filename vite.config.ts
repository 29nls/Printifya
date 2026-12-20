import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const pkg = JSON.parse(
  readFileSync(resolve(process.cwd(), "package.json"), "utf-8"),
) as { version: string };

export default defineConfig({
  plugins: [react()],
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  // Worker sebagai ES module: semua pemakai membuat worker dengan
  // `{ type: "module" }`, dan format es mendukung code-splitting — worker
  // ekspor PDF mengimpor jsPDF yang berisi dynamic import (html2canvas dll),
  // yang tidak bisa di-bundle dalam format iife.
  worker: { format: "es" },
  build: {
    chunkSizeWarningLimit: 600,
    rollupOptions: {
      output: {
        manualChunks(id) {
          // Helper preload Vite adalah modul virtual: tanpa pin di sini Rollup
          // bisa menaruhnya di chunk vendor-jspdf, membuat entry mengimpor
          // chunk jsPDF dan melanggar guard smoke.
          if (id.includes("preload-helper")) {
            return "vendor-react";
          }
          if (id.includes("node_modules")) {
            if (
              id.includes("react") ||
              id.includes("react-dom") ||
              id.includes("react-router-dom")
            ) {
              return "vendor-react";
            }
            if (id.includes("pdf-lib")) {
              return "vendor-pdf-lib";
            }
            if (id.includes("jspdf")) {
              return "vendor-jspdf";
            }
            if (id.includes("cropperjs")) {
              return "vendor-cropper";
            }
            if (id.includes("qrcode")) {
              return "vendor-qrcode";
            }
            if (id.includes("@mediapipe")) {
              return "vendor-mediapipe";
            }
          }
          },
      },
    },
  },
});

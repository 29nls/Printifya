/**
 * Deteksi wajah berbasis MediaPipe FaceDetector (BlazeFace, model TFLite).
 *
 * Menggantikan heuristik warna-kulit lama (`faceDetect.ts`) sebagai jalur
 * utama: akurasi jauh lebih tinggi (tidak terjebak latar kulit / dinding
 * warm), mendukung wajah non-frontal, dan bekerja pada foto hitam-putih.
 *
 * Arsitektur:
 * - WASM runtime (14.9 MB) + model BlazeFace (230 KB) dibundel lokal di
 *   `public/mediapipe/` agar tetap offline (APK tidak boleh ambil dari CDN).
 * - `FilesetResolver.forVisionTasks("/mediapipe/wasm")` memuat WASM dari
 *   aset lokal, bukan jsdelivr.
 * - Singleton: init sekali (lazy), di-memo. Detektor dibuat dalam mode IMAGE
 *   (`detect()` sinkron SETELAH init — `getFaceDetectorHandle()` harus
 *   ditunggu dulu); frame video beralih ke mode VIDEO via `setOptions` di
 *   `detectFaceForVideoAsync`, diserialkan agar pergantian mode tidak balapan.
 * - Fallback: delegate GPU yang gagal dibuat dicoba sekali dengan CPU.
 *   Bila MediaPipe gagal init (WASM/_SIMD tidak didukung, model
 *   rusak) atau gagal inferensi, jatuh ke heuristik warna-kulit lama
 *   (`detectFace` / `detectFaceFromPixels`). Jalur video per-frame juga
 *   fallback ke heuristik agar pipeline tidak berhenti.
 *
 * Kontrak output: `FaceRegion` ternormalisasi 0..1 — sama persis dengan
 * heuristik lama, jadi semua konsumen (`CropperEditor`, `autocrop`,
 * `faceEnhance`, `facePipeline`) tidak berubah.
 */
import type { FaceDetector, Detection } from "@mediapipe/tasks-vision";
import {
  detectFace as detectFaceHeuristic,
  detectFaceFromPixels as detectFaceFromPixelsHeuristic,
  type FaceRegion,
} from "../photo-studio/shared/faceDetect";

export type { FaceRegion } from "../photo-studio/shared/faceDetect";

/** Aset: wasm lokal (offline), model BlazeFace short-range float16. */
const WASM_BASE = "/mediapipe/wasm";
const MODEL_PATH = "/mediapipe/blaze_face_short_range.tflite";

type DetectableSource =
  | HTMLImageElement
  | HTMLCanvasElement
  | HTMLVideoElement
  | ImageBitmap
  | OffscreenCanvas;

interface DetectorHandle {
  /** Deteksi pada still image (mode IMAGE). Sinkron SETELAH init. */
  detect(source: DetectableSource, srcW: number, srcH: number): FaceRegion | null;
  /** Deteksi pada frame video (mode VIDEO, timestamp monoton). */
  detectForVideo(source: HTMLVideoElement | ImageBitmap, timestampMs: number, srcW: number, srcH: number): FaceRegion | null;
  /** Pindah mode IMAGE/VIDEO (setOptions async) — hanya handle aktif. */
  setRunningMode?(mode: "IMAGE" | "VIDEO"): Promise<void>;
  /** MediaPipe aktif? false → pemanggil tahu sedang memakai fallback. */
  readonly active: boolean;
}

/** Heuristik lama dibungkus sebagai handle "nonaktif" — kontrak sama. */
const heuristicHandle: DetectorHandle = {
  detect(source) {
    return detectFaceHeuristic(source as HTMLImageElement | HTMLCanvasElement);
  },
  detectForVideo(_source, _ts, _srcW, _srcH) {
    // Heuristik tidak punya jalur VIDEO; fallback akan dipanggil per-frame
    // lewat detectFaceFromPixelsHeuristic di pemanggil. Handle ini hanya
    // ditanya `active`-nya.
    return null;
  },
  active: false,
};

let detectorPromise: Promise<DetectorHandle> | null = null;
let cached: DetectorHandle | null = null;

/** Antrean serial pergantian mode — detect()/detectForVideo() sinkron, jadi
 *  ensure-mode + detect harus atomik agar panggilan IMAGE/VIDEO tak balapan. */
let modeQueue: Promise<void> = Promise.resolve();

function runInMode<T>(
  handle: DetectorHandle,
  mode: "IMAGE" | "VIDEO",
  fn: () => T
): Promise<T> {
  const run = modeQueue.then(async () => {
    await handle.setRunningMode?.(mode);
    return fn();
  });
  modeQueue = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}

/** Ambil handle detektor (init lazy, memo). Gagal → handle heuristik. */
export function getFaceDetectorHandle(): Promise<DetectorHandle> {
  if (cached) return Promise.resolve(cached);
  if (!detectorPromise) {
    detectorPromise = initMediaPipe().then((handle) => {
      if (handle.active) {
        cached = handle;
      } else {
        // Gagal total (GPU+CPU): jangan memo promise gagal selamanya — call
        // berikutnya boleh mencoba lagi; call ini tetap memakai heuristik.
        detectorPromise = null;
      }
      return handle;
    });
  }
  return detectorPromise;
}

async function initMediaPipe(): Promise<DetectorHandle> {
  try {
    const { FilesetResolver, FaceDetector: FaceDetectorClass } = await import("@mediapipe/tasks-vision");
    const vision = await FilesetResolver.forVisionTasks(WASM_BASE);
    // Dynamic import: static import pulls vendor-mediapipe into entry preload (smoke leak); lazy chunk only on first detect.
    const create = (delegate: "GPU" | "CPU") =>
      FaceDetectorClass.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: MODEL_PATH,
          delegate,
        },
        // Mode awal IMAGE: jalur utama foto diam memanggil detect(); frame
        // video beralih ke VIDEO via setOptions (lihat detectFaceForVideoAsync).
        runningMode: "IMAGE",
        minDetectionConfidence: 0.5,
      });
    let detector: FaceDetector;
    try {
      detector = await create("GPU");
    } catch {
      // GPU tidak tersedia (mis. konteks WebGL gagal) — coba sekali CPU.
      detector = await create("CPU");
    }
    let runningMode: "IMAGE" | "VIDEO" = "IMAGE";
    const handle: DetectorHandle = {
      detect(source, srcW, srcH) {
        const res = detector.detect(source as Parameters<FaceDetector["detect"]>[0]);
        return pickLargest(res.detections, srcW, srcH);
      },
      detectForVideo(source, timestampMs, srcW, srcH) {
        const res = detector.detectForVideo(
          source as Parameters<FaceDetector["detectForVideo"]>[0],
          timestampMs
        );
        return pickLargest(res.detections, srcW, srcH);
      },
      async setRunningMode(mode) {
        if (runningMode === mode) return;
        await detector.setOptions({ runningMode: mode });
        runningMode = mode;
      },
      active: true,
    };
    return handle;
  } catch {
    // WASM/SIMD/model gagal (GPU+CPU) — heuristik kulit lama tetap berjalan.
    return heuristicHandle;
  }
}

/** Ambil deteksi terbesar (BlazeFace bisa multi-face), ternormalisasi 0..1. */
function pickLargest(detections: Detection[], srcW: number, srcH: number): FaceRegion | null {
  if (!detections.length) return null;
  let best: Detection | null = null;
  let bestArea = -1;
  for (const d of detections) {
    const bb = d.boundingBox;
    if (!bb) continue;
    const area = bb.width * bb.height;
    if (area > bestArea) {
      bestArea = area;
      best = d;
    }
  }
  if (!best?.boundingBox) return null;
  const bb = best.boundingBox;
  return {
    x: Math.max(0, bb.originX / srcW),
    y: Math.max(0, bb.originY / srcH),
    w: bb.width / srcW,
    h: bb.height / srcH,
    area: Math.round(bestArea),
  };
}

/**
 * Deteksi wajah pada still image (async — tunggu init MediaPipe).
 * Fallback ke heuristik bila MediaPipe tidak aktif.
 */
export async function detectFaceAsync(source: HTMLImageElement | HTMLCanvasElement): Promise<FaceRegion | null> {
  const handle = await getFaceDetectorHandle();
  const srcW = source instanceof HTMLImageElement ? source.naturalWidth : source.width;
  const srcH = source instanceof HTMLImageElement ? source.naturalHeight : source.height;
  if (!srcW || !srcH) return null;
  if (handle.active) {
    try {
      // detect() hanya sah di mode IMAGE — pastikan mode dulu (serial).
      return await runInMode(handle, "IMAGE", () =>
        handle.detect(source, srcW, srcH)
      );
    } catch {
      // inferensi gagal → heuristik
    }
  }
  return detectFaceHeuristic(source);
}

/**
 * Deteksi wajah pada frame video (async — tunggu init MediaPipe).
 * Fallback: heuristik per-frame via piksel — pemanggil harus siapkan piksel.
 */
export async function detectFaceForVideoAsync(
  source: HTMLVideoElement | ImageBitmap,
  timestampMs: number,
  srcW: number,
  srcH: number
): Promise<FaceRegion | null> {
  const handle = await getFaceDetectorHandle();
  if (handle.active) {
    try {
      // detectForVideo() hanya sah di mode VIDEO — pastikan mode dulu (serial).
      return await runInMode(handle, "VIDEO", () =>
        handle.detectForVideo(source, timestampMs, srcW, srcH)
      );
    } catch {
      // inferensi gagal → heuristik
    }
  }
  // Heuristik: gambar frame ke kanvas kecil lalu deteksi piksel.
  return detectFrameHeuristic(source, srcW, srcH);
}

/** Jalur fallback heuristik untuk frame video (tanpa MediaPipe). */
function detectFrameHeuristic(
  source: HTMLVideoElement | ImageBitmap,
  srcW: number,
  srcH: number
): FaceRegion | null {
  if (!srcW || !srcH) return null;
  const MAX = 240;
  const scale = Math.min(1, MAX / Math.max(srcW, srcH));
  const w = Math.max(2, Math.round(srcW * scale));
  const h = Math.max(2, Math.round(srcH * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(source as CanvasImageSource, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);
  return detectFaceFromPixelsHeuristic(data, w, h, MAX);
}

/** Sudah init? (untuk UI yang mau tahu apakah MediaPipe aktif). */
export function isFaceDetectorReady(): boolean {
  return cached?.active ?? false;
}

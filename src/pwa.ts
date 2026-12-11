/**
 * Registrasi service worker PWA.
 *
 * Hanya di build produksi dan hanya di web: di dev server SW akan menyajikan
 * aset basi dan mematikan HMR, dan di dalam APK Capacitor seluruh aset sudah
 * lokal (registrasi justru bisa menahan pembaruan WebView).
 */
import { Capacitor } from "@capacitor/core";

export function registerServiceWorker(): void {
  if (!import.meta.env.PROD) return;
  if (Capacitor.isNativePlatform()) return;
  if (!("serviceWorker" in navigator)) return;

  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {
      // Offline shell bersifat bonus; kegagalan registrasi tidak boleh
      // mengganggu aplikasi yang tetap berjalan penuh dengan jaringan.
    });
  });
}

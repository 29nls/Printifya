/**
 * Registrasi service worker PWA.
 *
 * Hanya di build produksi: di dev server SW akan menyajikan aset basi dan
 * mematikan HMR.
 */
export function registerServiceWorker(): void {
  if (!import.meta.env.PROD) return;
  if (!("serviceWorker" in navigator)) return;

  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {
      // Offline shell bersifat bonus; kegagalan registrasi tidak boleh
      // mengganggu aplikasi yang tetap berjalan penuh dengan jaringan.
    });
  });
}

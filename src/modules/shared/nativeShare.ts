/**
 * Share utility for sharing files via the Web Share API, falling back to
 * download in browsers that do not support file sharing.
 */

import { downloadUrl } from "./downloadUrl";

export interface ShareOptions {
  /** Title for the share dialog */
  title?: string;
  /** Text to accompany the shared file */
  text?: string;
}

/**
 * Get MIME type from file extension
 */
function getMimeType(filename: string): string {
  const ext = filename.toLowerCase().split(".").pop();
  const mimeTypes: Record<string, string> = {
    pdf: "application/pdf",
    png: "image/png",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    webp: "image/webp",
    webm: "video/webm",
    mp4: "video/mp4",
  };
  return mimeTypes[ext ?? ""] ?? "application/octet-stream";
}

/**
 * Share a file via the Web Share API.
 * Falls back to download if sharing is not available.
 *
 * @param blob - The file blob to share
 * @param filename - The filename for the shared file
 * @param options - Share options (title, text)
 */
export async function shareFile(
  blob: Blob,
  filename: string,
  options: ShareOptions = {}
): Promise<boolean> {
  const { title = "Printifya", text = "" } = options;

  // Try Web Share API on supported browsers
  if (typeof navigator.share === "function") {
    try {
      const file = new File([blob], filename, { type: getMimeType(filename) });
      const shareData: ShareData = {
        title,
        text,
        files: [file],
      };

      if (navigator.canShare && navigator.canShare(shareData)) {
        await navigator.share(shareData);
        return true;
      }
    } catch (error) {
      // User cancelled share or error occurred
      console.warn("Web Share API failed, falling back to download:", error);
      // Fall through to download fallback
    }
  }

  // Fallback to download
  const objectUrl = URL.createObjectURL(blob);
  downloadUrl(objectUrl, filename);
  return false;
}

/**
 * Share a PDF document specifically.
 * Convenience wrapper with PDF-specific defaults.
 */
export async function sharePdf(
  blob: Blob,
  filename: string,
  options: ShareOptions = {}
): Promise<boolean> {
  return shareFile(blob, filename, {
    title: "Bagikan PDF",
    text: `PDF dari ${filename}`,
    ...options,
  });
}

/**
 * Share a photo/image.
 * Convenience wrapper with image-specific defaults.
 */
export async function sharePhoto(
  blob: Blob,
  filename: string,
  options: ShareOptions = {}
): Promise<boolean> {
  return shareFile(blob, filename, {
    title: "Bagikan Foto",
    text: "Foto dari Printifya",
    ...options,
  });
}

/**
 * Check if native sharing is available on this platform.
 */
export function isNativeShareAvailable(): boolean {
  return typeof navigator.share === "function";
}

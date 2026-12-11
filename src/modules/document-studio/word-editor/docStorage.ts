/**
 * Autosave isi Word Editor (judul + HTML dokumen) lewat `versionedStore`.
 *
 * Sebelumnya modul ini hanya menyimpan ukuran kertas, jadi menutup tab
 * membuang seluruh dokumen. Ukuran kertas tetap di `PAPER_KEY` (preferensi);
 * yang disimpan di sini adalah isi yang ditulis pengguna.
 */

import {
  pickString,
  readVersioned,
  writeVersioned,
  type VersionedSpec,
  type WriteResult,
} from "../../shared/versionedStore";

const DOC_KEY = "printifya.word-editor.doc";

/**
 * Batas isi HTML yang disimpan otomatis. Gambar disisipkan sebagai data URL
 * (≤800 px, JPEG 0.85), jadi hanya dokumen bergambar banyak yang mendekati
 * batas ini. Di atas batas, autosave dilewati dan pengguna diberi tahu —
 * menulis setengah dokumen lebih buruk daripada tidak menulis.
 */
export const MAX_DOC_CHARS = 400_000;

export interface WordDoc {
  title: string;
  html: string;
}

function validate(value: unknown): WordDoc | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return null;
  }
  return {
    title: pickString(value, "title", "Dokumen Tanpa Judul"),
    html: pickString(value, "html"),
  };
}

const SPEC: VersionedSpec<WordDoc> = {
  key: DOC_KEY,
  version: 1,
  migrations: [],
  validate,
};

export interface DocLoad {
  doc: WordDoc | null;
  /** Data ditulis versi aplikasi lebih baru — jangan ditimpa. */
  locked: boolean;
  /** Data tersimpan tidak bisa dibaca; dokumen baru tetap bisa dibuat. */
  unreadable: boolean;
}

export function loadDoc(): DocLoad {
  const result = readVersioned(SPEC);
  switch (result.status) {
    case "empty":
      return { doc: null, locked: false, unreadable: false };
    case "current":
    case "migrated":
      return { doc: result.value, locked: false, unreadable: false };
    case "future":
      return { doc: null, locked: true, unreadable: false };
    default:
      return { doc: null, locked: false, unreadable: true };
  }
}

export function saveDoc(doc: WordDoc): WriteResult {
  return writeVersioned(SPEC, doc);
}

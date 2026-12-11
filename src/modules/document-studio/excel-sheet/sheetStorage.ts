/**
 * Autosave grid + format angka Excel Sheet lewat `versionedStore`.
 *
 * Modul ini sebelumnya tidak menyimpan apa pun, jadi menutup tab membuang
 * seluruh isi lembar. Bentuk tersimpan dinormalkan ke dimensi tetap
 * (`SHEET_NAMES.length` × `ROWS` × `COLS`) supaya perubahan ukuran grid di
 * rilis berikutnya tidak membuat pembacaan gagal.
 */

import {
  readVersioned,
  writeVersioned,
  type VersionedSpec,
  type WriteResult,
} from "../../shared/versionedStore";
import { COLS, ROWS, SHEET_NAMES, type SheetGrid } from "./spreadsheet";

const SHEET_KEY = "printifya.excel-sheet.sheet";

export interface SheetDoc {
  /** Selalu `SHEET_NAMES.length` lembar, masing-masing `ROWS`×`COLS`. */
  grids: SheetGrid[];
  /** Kunci `${sheet},${row},${col}` → kode format. */
  formats: Record<string, string>;
}

function emptyGrid(): SheetGrid {
  return Array.from({ length: ROWS }, () => Array.from({ length: COLS }, () => ""));
}

function normalizeGrid(value: unknown): SheetGrid {
  const grid = emptyGrid();
  if (!Array.isArray(value)) return grid;
  for (let r = 0; r < ROWS; r++) {
    const row: unknown = value[r];
    if (!Array.isArray(row)) continue;
    for (let c = 0; c < COLS; c++) {
      const cell: unknown = row[c];
      if (typeof cell === "string") grid[r][c] = cell;
    }
  }
  return grid;
}

const FORMAT_KEY = /^([01]),(\d{1,2}),(\d{1,2})$/;

function normalizeFormats(value: unknown): Record<string, string> {
  const formats: Record<string, string> = {};
  if (typeof value !== "object" || value === null) return formats;
  for (const [key, fmt] of Object.entries(value)) {
    if (typeof fmt !== "string") continue;
    const m = FORMAT_KEY.exec(key);
    if (!m) continue;
    const row = Number(m[2]);
    const col = Number(m[3]);
    if (row >= ROWS || col >= COLS) continue;
    formats[key] = fmt;
  }
  return formats;
}

function validate(value: unknown): SheetDoc | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return null;
  }
  const src = value as Record<string, unknown>;
  const grids: unknown = src.grids;
  if (!Array.isArray(grids)) return null;
  return {
    grids: SHEET_NAMES.map((_, s) => normalizeGrid(grids[s])),
    formats: normalizeFormats(src.formats),
  };
}

const SPEC: VersionedSpec<SheetDoc> = {
  key: SHEET_KEY,
  version: 1,
  migrations: [],
  validate,
};

export interface SheetLoad {
  sheet: SheetDoc | null;
  /** Data ditulis versi aplikasi lebih baru — jangan ditimpa. */
  locked: boolean;
  /** Data tersimpan tidak bisa dibaca; lembar baru tetap bisa dipakai. */
  unreadable: boolean;
}

export function loadSheet(): SheetLoad {
  const result = readVersioned(SPEC);
  switch (result.status) {
    case "empty":
      return { sheet: null, locked: false, unreadable: false };
    case "current":
    case "migrated":
      return { sheet: result.value, locked: false, unreadable: false };
    case "future":
      return { sheet: null, locked: true, unreadable: false };
    default:
      return { sheet: null, locked: false, unreadable: true };
  }
}

export function saveSheet(sheet: SheetDoc): WriteResult {
  return writeVersioned(SPEC, sheet);
}

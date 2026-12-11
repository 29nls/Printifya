import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { COLS, ROWS, SHEET_NAMES } from "./spreadsheet";
import { loadSheet, saveSheet } from "./sheetStorage";

const KEY = "printifya.excel-sheet.sheet";

interface FakeStorage {
  map: Map<string, string>;
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
}

/** localStorage palsu — vitest berjalan di Node tanpa DOM (lihat downloadUrl.test.ts). */
function createStorage(): FakeStorage {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
    removeItem: (key: string) => {
      map.delete(key);
    },
  };
}

function grid(fill = ""): string[][] {
  return Array.from({ length: ROWS }, () => Array.from({ length: COLS }, () => fill));
}

let store: FakeStorage;

beforeEach(() => {
  store = createStorage();
  vi.stubGlobal("localStorage", store);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("sheetStorage — autosave lembar Excel", () => {
  it("kosong saat belum ada data", () => {
    expect(loadSheet()).toEqual({ sheet: null, locked: false, unreadable: false });
  });

  it("tulis lalu baca kembali sel dan format", () => {
    const grids = [grid(), grid()];
    grids[0][0][0] = "10";
    grids[1][2][3] = "=SUM(Sheet1!A1:A3)";
    expect(saveSheet({ grids, formats: { "0,0,0": "0.00" } }).ok).toBe(true);

    const load = loadSheet();
    expect(load.sheet?.grids[0][0][0]).toBe("10");
    expect(load.sheet?.grids[1][2][3]).toBe("=SUM(Sheet1!A1:A3)");
    expect(load.sheet?.formats).toEqual({ "0,0,0": "0.00" });
  });

  it("grid tersimpan dinormalkan ke dimensi saat ini", () => {
    store.map.set(
      KEY,
      JSON.stringify({
        v: 1,
        d: { grids: [[["a", 7]], "rusak"], formats: {} },
      })
    );
    const load = loadSheet();
    expect(load.sheet?.grids).toHaveLength(SHEET_NAMES.length);
    expect(load.sheet?.grids[0]).toHaveLength(ROWS);
    expect(load.sheet?.grids[0][0]).toHaveLength(COLS);
    expect(load.sheet?.grids[0][0][0]).toBe("a");
    expect(load.sheet?.grids[0][0][1]).toBe("");
    expect(load.sheet?.grids[1][0][0]).toBe("");
  });

  it("format di luar grid atau berkunci salah dibuang", () => {
    store.map.set(
      KEY,
      JSON.stringify({
        v: 1,
        d: {
          grids: [grid(), grid()],
          formats: {
            "0,0,0": "0.00",
            "1,24,11": "0",
            "0,25,0": "0",
            "2,0,0": "0",
            "x,0,0": "0",
            "0,1,1": 5,
          },
        },
      })
    );
    expect(loadSheet().sheet?.formats).toEqual({
      "0,0,0": "0.00",
      "1,24,11": "0",
    });
  });

  it("data versi lebih baru → locked, tanpa hidrasi dan tanpa tulis", () => {
    store.map.set(KEY, JSON.stringify({ v: 2, d: { grids: [], formats: {} } }));
    const before = store.map.get(KEY);
    expect(loadSheet()).toEqual({ sheet: null, locked: true, unreadable: false });
    expect(store.map.get(KEY)).toBe(before);
  });

  it("payload tanpa grids → unreadable", () => {
    store.map.set(KEY, JSON.stringify({ v: 1, d: { formats: {} } }));
    expect(loadSheet()).toEqual({ sheet: null, locked: false, unreadable: true });
  });
});

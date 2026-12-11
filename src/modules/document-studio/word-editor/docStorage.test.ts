import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadDoc, MAX_DOC_CHARS, saveDoc } from "./docStorage";

const KEY = "printifya.word-editor.doc";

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

let store: FakeStorage;

beforeEach(() => {
  store = createStorage();
  vi.stubGlobal("localStorage", store);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("docStorage — autosave dokumen Word", () => {
  it("kosong saat belum ada data", () => {
    expect(loadDoc()).toEqual({ doc: null, locked: false, unreadable: false });
  });

  it("tulis lalu baca kembali judul dan HTML", () => {
    expect(saveDoc({ title: "Laporan", html: "<p>isi</p>" }).ok).toBe(true);
    const load = loadDoc();
    expect(load.doc).toEqual({ title: "Laporan", html: "<p>isi</p>" });
    expect(load.locked).toBe(false);
  });

  it("field hilang/berubah tipe jatuh ke default, bukan membuang dokumen", () => {
    store.map.set(KEY, JSON.stringify({ v: 1, d: { html: 42 } }));
    expect(loadDoc().doc).toEqual({
      title: "Dokumen Tanpa Judul",
      html: "",
    });
  });

  it("data versi lebih baru → locked, tanpa hidrasi dan tanpa tulis", () => {
    store.map.set(KEY, JSON.stringify({ v: 2, d: { title: "baru", html: "<p>x</p>" } }));
    const before = store.map.get(KEY);
    expect(loadDoc()).toEqual({ doc: null, locked: true, unreadable: false });
    expect(store.map.get(KEY)).toBe(before);
  });

  it("JSON rusak dibaca sebagai kosong (perilaku loadJSON bersama)", () => {
    store.map.set(KEY, "{bukan json");
    expect(loadDoc()).toEqual({ doc: null, locked: false, unreadable: false });
  });

  it("bentuk payload salah → unreadable", () => {
    store.map.set(KEY, JSON.stringify({ v: 1, d: "bukan objek" }));
    expect(loadDoc()).toEqual({ doc: null, locked: false, unreadable: true });
  });

  it("batas ukuran di bawah anggaran localStorage bersama", () => {
    expect(MAX_DOC_CHARS).toBeLessThan(1024 * 1024);
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";

// --- Mock Capacitor (vitest berjalan di Node tanpa platform native) ---
// Kontrak plugin @capacitor/share di Android: opsi `files` hanya menerima
// file:// URL; data URL base64 ditolak dengan "only file urls are
// supported". Uji ini menjaga nativeShare menulis blob ke cache dan
// membagikan URI file-nya, bukan data URL-nya.

const shareMock = vi.fn().mockResolvedValue({ activityType: "" });
vi.mock("@capacitor/share", () => ({
  Share: { share: (...args: unknown[]) => shareMock(...args) },
}));

vi.mock("@capacitor/core", () => ({
  Capacitor: { isNativePlatform: () => true },
}));

const mkdirMock = vi.fn().mockResolvedValue(undefined);
const writeFileMock = vi.fn().mockResolvedValue(undefined);
const getUriMock = vi
  .fn()
  .mockResolvedValue({ uri: "file:///cache/share-cache/hasil.pdf" });
vi.mock("@capacitor/filesystem", () => ({
  Directory: { Cache: "CACHE" },
  Filesystem: {
    mkdir: (...args: unknown[]) => mkdirMock(...args),
    writeFile: (...args: unknown[]) => writeFileMock(...args),
    getUri: (...args: unknown[]) => getUriMock(...args),
  },
}));

import { shareFile } from "./nativeShare";

// --- Fake FileReader (Node tidak punya FileReader) ---
class FakeFileReader {
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  result: string | null = null;
  error: Error | null = null;
  readAsDataURL: () => void = () => {
    this.result = "data:application/pdf;base64,AAAA";
    queueMicrotask(() => this.onload?.());
  };
}

beforeEach(() => {
  vi.stubGlobal("FileReader", FakeFileReader);
  shareMock.mockClear();
  mkdirMock.mockClear();
  writeFileMock.mockClear();
  getUriMock.mockClear();
});

describe("shareFile — jalur native (Android/iOS)", () => {
  it("blob ditulis ke cache dan Share menerima file:// URI, bukan data URL", async () => {
    const blob = new Blob(["%PDF"], { type: "application/pdf" });

    await expect(shareFile(blob, "hasil.pdf")).resolves.toBe(true);

    // Isi cache: base64 TANPA prefix data: (format yang diminta writeFile).
    expect(writeFileMock).toHaveBeenCalledWith({
      path: "share-cache/hasil.pdf",
      data: "AAAA",
      directory: "CACHE",
    });
    expect(getUriMock).toHaveBeenCalledWith({
      path: "share-cache/hasil.pdf",
      directory: "CACHE",
    });

    // Plugin Share: files berisi file:// URI hasil getUri.
    expect(shareMock).toHaveBeenCalledTimes(1);
    const opts = shareMock.mock.calls[0][0] as { files?: string[] };
    expect(opts.files).toEqual(["file:///cache/share-cache/hasil.pdf"]);
    expect(opts.files?.[0].startsWith("data:")).toBe(false);
  });
});

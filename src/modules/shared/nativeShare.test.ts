import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const downloadMock = vi.fn();
vi.mock("./downloadUrl", () => ({
  downloadUrl: (...args: unknown[]) => downloadMock(...args),
}));

import { shareFile } from "./nativeShare";

beforeEach(() => {
  downloadMock.mockClear();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("shareFile — Web Share API", () => {
  it("membagikan File dengan MIME sesuai ekstensi", async () => {
    const shareMock = vi.fn().mockResolvedValue(undefined);
    const canShareMock = vi.fn().mockReturnValue(true);
    vi.stubGlobal("navigator", { share: shareMock, canShare: canShareMock });

    const blob = new Blob(["%PDF"], { type: "application/pdf" });
    await expect(
      shareFile(blob, "hasil.pdf", { title: "Judul", text: "Teks" }),
    ).resolves.toBe(true);

    expect(canShareMock).toHaveBeenCalledTimes(1);
    expect(shareMock).toHaveBeenCalledTimes(1);
    const data = shareMock.mock.calls[0][0] as ShareData;
    expect(data.title).toBe("Judul");
    expect(data.text).toBe("Teks");
    expect(data.files?.[0]).toBeInstanceOf(File);
    expect(data.files?.[0].name).toBe("hasil.pdf");
    expect(data.files?.[0].type).toBe("application/pdf");
    expect(downloadMock).not.toHaveBeenCalled();
  });

  it("jatuh ke unduhan saat Web Share API tidak tersedia", async () => {
    vi.stubGlobal("navigator", {});
    const createObjectURL = vi.fn(() => "blob:test");
    vi.stubGlobal("URL", { createObjectURL });

    const blob = new Blob(["%PDF"], { type: "application/pdf" });
    await expect(shareFile(blob, "hasil.pdf")).resolves.toBe(false);

    expect(createObjectURL).toHaveBeenCalledWith(blob);
    expect(downloadMock).toHaveBeenCalledWith("blob:test", "hasil.pdf");
  });

  it("jatuh ke unduhan saat pengguna membatalkan share", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubGlobal("navigator", {
      share: vi.fn().mockRejectedValue(new Error("Share canceled")),
      canShare: vi.fn().mockReturnValue(true),
    });
    vi.stubGlobal("URL", { createObjectURL: vi.fn(() => "blob:test") });

    const blob = new Blob(["%PDF"], { type: "application/pdf" });
    await expect(shareFile(blob, "hasil.pdf")).resolves.toBe(false);

    expect(warnSpy).toHaveBeenCalled();
    expect(downloadMock).toHaveBeenCalledWith("blob:test", "hasil.pdf");
  });
});

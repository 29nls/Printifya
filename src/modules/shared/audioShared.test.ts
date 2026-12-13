import { describe, expect, it, vi } from "vitest";
import {
  createSharedAudioState,
  resolveSharedAudioBuffer,
} from "./audioShared";

describe("resolveSharedAudioBuffer", () => {
  it("decode yang menolak → resolve null sesuai kontrak (bukan rejection ter-cache)", async () => {
    const state = createSharedAudioState();
    const decode = vi.fn(async (): Promise<AudioBuffer | null> => {
      throw new Error("decode gagal");
    });

    await expect(resolveSharedAudioBuffer(state, decode)).resolves.toBeNull();
    // Kegagalan ikut ter-cache: pemanggil berikutnya menerima null yang
    // sama tanpa menjalankan decode ulang.
    await expect(resolveSharedAudioBuffer(state, decode)).resolves.toBeNull();
    expect(decode).toHaveBeenCalledTimes(1);
  });
});

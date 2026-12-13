import { describe, expect, it } from "vitest";
import { escposText } from "./qzClient";

describe("escposText", () => {
  it("menghasilkan base64 ESC/POS yang round-trip utuh", () => {
    const b64 = escposText("TOKOKU", "Total Rp10.000");
    const binary = atob(b64);
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    expect(bytes[0]).toBe(0x1b); // ESC @ init
    const text = new TextDecoder().decode(bytes);
    expect(text).toContain("TOKOKU\n");
    expect(text).toContain("Total Rp10.000\n\n");
    expect(bytes[bytes.length - 4]).toBe(0x1d); // GS V partial cut
  });

  it("tidak melempar RangeError untuk teks besar (dulu: spread ke fromCharCode)", () => {
    const big = "A".repeat(200_000);
    const b64 = escposText("HEADER", big);
    const binary = atob(b64);
    expect(binary.length).toBeGreaterThan(200_000);
    expect(binary).toContain(big);
  });

  it("menangani header/teks UTF-8 di luar ASCII", () => {
    const b64 = escposText("Café — Toko", "Terima kasih ✓");
    const binary = atob(b64);
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    const text = new TextDecoder().decode(bytes);
    expect(text).toContain("Café — Toko\n");
    expect(text).toContain("Terima kasih ✓\n\n");
  });
});

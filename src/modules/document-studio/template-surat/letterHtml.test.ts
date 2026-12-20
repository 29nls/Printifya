import { describe, it, expect } from "vitest";
import { buildLetterHtml, type LetterData } from "./letterHtml";

const LETTER: LetterData = {
  instansi: "PT Printifya Nusantara",
  alamat: "Jl. Merdeka No. 45, Jakarta Pusat 10110",
  logo: null,
  kode: "PRINTIFYA",
  seq: 1,
  tanggal: "2026-08-15",
  nomor: "001/PRINTIFYA/VIII/2026",
  lampiran: "1 berkas",
  perihal: "Undangan Rapat",
  kepada: "Yth. Bapak/Ibu\nDi tempat",
  isi: "Dengan ini kami mengundang.",
  penutup: "Demikian surat ini kami sampaikan.",
  nama: "Budi Santoso",
  jabatan: "Direktur Utama",
};

describe("buildLetterHtml", () => {
  it("blok tanda tangan memuat jabatan, tanggal, lalu nama (seperti pratinjau & PDF)", () => {
    const html = buildLetterHtml(LETTER);
    const jabatanIdx = html.indexOf("Direktur Utama");
    const tanggalIdx = html.indexOf("15 Agustus 2026");
    const namaIdx = html.indexOf("Budi Santoso");
    expect(tanggalIdx).toBeGreaterThan(-1);
    expect(jabatanIdx).toBeGreaterThan(-1);
    expect(namaIdx).toBeGreaterThan(jabatanIdx);
    expect(tanggalIdx).toBeGreaterThan(jabatanIdx);
    expect(tanggalIdx).toBeLessThan(namaIdx);
  });
});

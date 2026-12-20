import { describe, expect, it, vi } from "vitest";
import {
  buildCsv,
  cellDisplay,
  colHeader,
  evaluateRaw,
  parseCsv,
  serialFromLocalDate,
  startOfLocalDaySerial,
  type SheetGrid,
} from "./spreadsheet";

/** Grid kecil untuk tes (evaluator memeriksa batas dinamis). */
function g(rows: string[][]): SheetGrid {
  return rows;
}

/** Dua lembar; Sheet2 kosong kecuali diisi. */
function twoSheets(rows1: string[][], rows2: string[][] = []): SheetGrid[] {
  return [g(rows1), g(rows2)];
}

describe("evaluateRaw — literal & aritmatika", () => {
  it("angka polos, teks, dan sel kosong", () => {
    const grids = [g([])];
    expect(evaluateRaw("42", grids)).toBe(42);
    expect(evaluateRaw("-7", grids)).toBe(-7);
    expect(evaluateRaw("3.14", grids)).toBe(3.14);
    expect(evaluateRaw("abc", grids)).toBe("abc");
    expect(evaluateRaw("", grids)).toBe(0);
    expect(evaluateRaw("   ", grids)).toBe(0);
  });

  it("prioritas operator & kurung", () => {
    const grids = [g([])];
    expect(evaluateRaw("=1+2*3", grids)).toBe(7);
    expect(evaluateRaw("=(1+2)*3", grids)).toBe(9);
    expect(evaluateRaw("=10/4", grids)).toBe(2.5);
    expect(evaluateRaw("=10-4-3", grids)).toBe(3);
    expect(evaluateRaw("=-5+3", grids)).toBe(-2);
    expect(evaluateRaw("=+5", grids)).toBe(5);
  });

  it("pembagian nol → Infinity (tampil #DIV/0!), bukan NaN", () => {
    const grids = [g([])];
    expect(evaluateRaw("=1/0", grids)).toBe(Infinity);
    expect(cellDisplay("=1/0", grids)).toBe("#DIV/0!");
  });

  it("token tak dikenal / nama salah → NaN (#ERROR!)", () => {
    const grids = [g([])];
    expect(evaluateRaw("=abc", grids)).toBeNaN();
    expect(cellDisplay("=abc", grids)).toBe("#ERROR!");
  });

  it("string literal dengan kutip ganda ter-escape", () => {
    const grids = [g([])];
    expect(evaluateRaw('="a""b"', grids)).toBe('a"b');
  });
});

describe("evaluateRaw — perbandingan", () => {
  it("= <> < > <= >= menghasilkan 1/0", () => {
    const grids = [g([])];
    expect(evaluateRaw("=3=3", grids)).toBe(1);
    expect(evaluateRaw("=3<>4", grids)).toBe(1);
    expect(evaluateRaw("=5<3", grids)).toBe(0);
    expect(evaluateRaw("=5>=5", grids)).toBe(1);
    expect(evaluateRaw('="a"="a"', grids)).toBe(1);
    expect(evaluateRaw('="a"<"b"', grids)).toBe(1);
    expect(evaluateRaw("=1<=0", grids)).toBe(0);
  });
});

describe("evaluateRaw — referensi sel & rentang", () => {
  it("referensi mengevaluasi isi sel (cascading formula)", () => {
    const grids = [g([["=A2*2"], ["21"]])];
    expect(evaluateRaw("=A1", grids)).toBe(42);
  });

  it("sel kosong → 0; sel di luar batas → NaN", () => {
    const grids = [g([["=B1+5", ""], ["", ""]])]; // B1 kosong, dalam batas
    expect(evaluateRaw("=B1+5", grids)).toBe(5);
    expect(evaluateRaw("=Z99", grids)).toBeNaN();
    expect(evaluateRaw("=A5", grids)).toBeNaN(); // di luar 2 baris
  });

  it("teks dalam konteks angka → NaN (#ERROR!)", () => {
    const grids = [g([["abc", "=A1+1"]])];
    expect(evaluateRaw("=A1+1", grids)).toBeNaN();
    expect(cellDisplay("=A1+1", grids)).toBe("#ERROR!");
  });
});

describe("evaluateRaw — fungsi", () => {
  it("SUM rentang, teks & kosong dilewati", () => {
    const grids = [g([["1", "2", "3"], ["4", "5", "x"], ["", "6"]])];
    // A1:B3 = 1+4+2+5+6 = 18 (A3 kosong & sel teks "x" dilewati)
    expect(evaluateRaw("=SUM(A1:B3)", grids)).toBe(18);
    expect(evaluateRaw("=SUM(A1:C1)", grids)).toBe(6);
  });

  it("AVERAGE/MIN/MAX/COUNT", () => {
    const grids = [g([["1", "2", "3", "4"]])];
    expect(evaluateRaw("=AVERAGE(A1:D1)", grids)).toBe(2.5);
    expect(evaluateRaw("=MIN(A1:D1)", grids)).toBe(1);
    expect(evaluateRaw("=MAX(A1:D1)", grids)).toBe(4);
    expect(evaluateRaw("=COUNT(A1:D1)", grids)).toBe(4);
  });

  it("COUNTA / PRODUCT / ABS / INT / PMT (formula lanjutan & finansial)", () => {
    const grids = [g([["10", "20", "teks", ""]])];
    expect(evaluateRaw("=COUNTA(A1:D1)", grids)).toBe(3); // teks & angka terhitung, sel kosong dilewati
    expect(evaluateRaw("=PRODUCT(A1:B1)", grids)).toBe(200);
    expect(evaluateRaw("=ABS(-45.6)", grids)).toBe(45.6);
    expect(evaluateRaw("=INT(45.9)", grids)).toBe(45);
    expect(evaluateRaw("=INT(-45.1)", grids)).toBe(-46);
    // PMT pinjaman 1000 dengan bunga 10% selama 1 periode
    // PMT = -(0.1 * 1000 * 1.1) / (1.1 - 1) = -1100
    expect(evaluateRaw("=ROUND(PMT(0.1, 1, 1000), 2)", grids)).toBe(-1100);
  });

  it("AVERAGE rentang kosong → NaN; SUM kosong → 0", () => {
    const grids = [g([["1", "2"]])];
    expect(evaluateRaw("=SUM(C1:E1)", grids)).toBe(0); // semua kosong
    expect(evaluateRaw("=AVERAGE(C1:E1)", grids)).toBeNaN();
  });

  it("IF dengan kondisi & percabangan", () => {
    const grids = [g([["5"]])];
    expect(evaluateRaw('=IF(A1>3,"besar","kecil")', grids)).toBe("besar");
    expect(evaluateRaw('=IF(A1>10,"besar","kecil")', grids)).toBe("kecil");
    expect(evaluateRaw('=IF(1,"x","y")', grids)).toBe("x");
    expect(evaluateRaw('=IF(0,"x","y")', grids)).toBe("y");
  });

  it("IF malas: cabang mati tak dievaluasi (bukan NaN/error)", () => {
    const grids = [g([])];
    // Cabang mati berisi pembagian nol / nama tak dikenal / sampah:
    // hasil cabang hidup tetap keluar, bukan NaN.
    expect(evaluateRaw('=IF(1,"x",1/0)', grids)).toBe("x");
    expect(evaluateRaw('=IF(0,1/0,"y")', grids)).toBe("y");
    expect(evaluateRaw('=IF(1,"x",FOO)', grids)).toBe("x");
    expect(evaluateRaw('=IF(0,FOO,"y")', grids)).toBe("y");
    expect(evaluateRaw('=IF(1,"x",1+*2)', grids)).toBe("x");
    // Error di cabang TERPILIH tetap muncul (1/0 = Infinity di evaluator ini,
    // nama tak dikenal = NaN).
    expect(evaluateRaw('=IF(0,"x",1/0)', grids)).toBe(Infinity);
    expect(evaluateRaw('=IF(1,FOO,"y")', grids)).toBeNaN();
    // IF bersarang di cabang mati ikut dilewati utuh.
    expect(evaluateRaw('=IF(1,"x",IF(0,FOO,1/0))', grids)).toBe("x");
    expect(evaluateRaw('=IF(0,IF(1,FOO,2),"y")', grids)).toBe("y");
    // IF di dalam ekspresi lain tetap lazily benar.
    expect(evaluateRaw('=IF(1,10,1/0)+1', grids)).toBe(11);
  });

  it("CONCATENATE (angka ikut di-String) & LEN", () => {
    const grids = [g([])];
    expect(evaluateRaw('=CONCATENATE("a","b",1)', grids)).toBe("ab1");
    expect(evaluateRaw('=LEN("abc")', grids)).toBe(3);
    expect(evaluateRaw("=LEN(123)", grids)).toBe(3);
  });

  it("ROUND (termasuk digit negatif)", () => {
    const grids = [g([])];
    expect(evaluateRaw("=ROUND(3.14159,2)", grids)).toBe(3.14);
    expect(evaluateRaw("=ROUND(2.5,0)", grids)).toBe(3);
    expect(evaluateRaw("=ROUND(1234,-2)", grids)).toBe(1200);
  });

  it("TODAY/NOW → serial tanggal (hari sejak 1899-12-30)", () => {
    const grids = [g([])];
    const today = evaluateRaw("=TODAY()", grids);
    const now = evaluateRaw("=NOW()", grids);
    expect(typeof today).toBe("number");
    expect(Number.isInteger(today)).toBe(true);
    expect(today as number).toBeGreaterThan(40000); // ≥ ~2009
    expect((now as number) - (today as number)).toBeGreaterThanOrEqual(0);
    expect((now as number) - (today as number)).toBeLessThan(1);
  });

  it("serial dibangun dari komponen waktu LOKAL, bukan UTC", () => {
    // `formatSerialDate` membaca serial sebagai waktu dinding UTC (memakai
    // getUTC*), jadi komponen lokal harus dibangun lewat Date.UTC agar
    // pengguna melihat tanggal/jamnya sendiri. Harapan dihitung dari
    // komponen yang sama, sehingga asersi ini tidak bergantung zona waktu
    // mesin uji.
    const epoch = Date.UTC(1899, 11, 30);
    const local = new Date(2026, 8, 13, 6, 30, 15);

    expect(serialFromLocalDate(local)).toBe(
      (Date.UTC(2026, 8, 13, 6, 30, 15) - epoch) / 86400000
    );
    expect(startOfLocalDaySerial(local)).toBe(
      (Date.UTC(2026, 8, 13) - epoch) / 86400000
    );
  });

  it("NOW() - TODAY() selalu di [0,1) — uji regresi basis waktu campuran", () => {
    // Instan di dekat batas hari UTC. Di zona non-UTC, tanggal lokal dan
    // tanggal UTC berbeda di titik ini — persis kondisi yang dulu membuat
    // TODAY() (basis lokal) dan NOW() (basis UTC) berselisih ~satu hari.
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date("2026-09-12T23:00:00Z"));
      const grids = [g([])];
      const now = evaluateRaw("=NOW()", grids) as number;
      const today = evaluateRaw("=TODAY()", grids) as number;
      expect(now - today).toBeGreaterThanOrEqual(0);
      expect(now - today).toBeLessThan(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("TODAY()/NOW() mengikuti jam sistem, bukan waktu nyata", () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date("2026-03-05T02:15:30Z"));
      const grids = [g([])];
      const d = new Date();
      const epoch = Date.UTC(1899, 11, 30);

      expect(evaluateRaw("=TODAY()", grids)).toBe(
        (Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - epoch) /
          86400000
      );
      expect(evaluateRaw("=NOW()", grids)).toBe(serialFromLocalDate(d));
    } finally {
      vi.useRealTimers();
    }
  });

  it("=NOW() dengan format tampil sebagai tanggal & jam LOKAL", () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date("2026-03-05T02:15:30Z"));
      const grids = [g([])];
      const d = new Date();
      const pad = (n: number) => String(n).padStart(2, "0");
      const expected = `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
      expect(cellDisplay("=NOW()", grids, 0, "dd/mm/yyyy hh:mm")).toBe(
        expected
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it("fungsi tak dikenal → NaN", () => {
    const grids = [g([])];
    expect(evaluateRaw("=FOO(1)", grids)).toBeNaN();
  });
});

describe("evaluateRaw — referensi antar-lembar", () => {
  it("Sheet2!A1 dalam formula Sheet1", () => {
    const grids = twoSheets([["=Sheet2!A1*3"]], [["7"]]);
    expect(evaluateRaw("=Sheet2!A1*3", grids, 0)).toBe(21);
  });

  it("rentang lintas lembar SUM(Sheet2!A1:B2)", () => {
    const grids = twoSheets([["=SUM(Sheet2!A1:B2)"]], [["1", "2"], ["3", "4"]]);
    expect(evaluateRaw("=SUM(Sheet2!A1:B2)", grids, 0)).toBe(10);
  });

  it("referensi tanpa nama lembar → lembar formula berada", () => {
    const grids = twoSheets([["=A1+1"]], [["41"]]);
    expect(evaluateRaw("=A1+1", grids, 1)).toBe(42); // Sheet2: A1 kosong → 0 + 1? A1 = "41" di baris 0
  });

  it("lembar tak dikenal: referensi tunggal → NaN; rentang → kosong (0)", () => {
    const grids = twoSheets([["=Sheet9!A1", "=SUM(Sheet9!A1:B1)"]], []);
    expect(evaluateRaw("=Sheet9!A1", grids, 0)).toBeNaN();
    expect(evaluateRaw("=SUM(Sheet9!A1:B1)", grids, 0)).toBe(0);
  });
});

describe("evaluateRaw — deteksi siklus", () => {
  it("siklus satu lembar A1↔B1 → NaN", () => {
    const grids = [g([["=B1", "=A1"]])];
    expect(evaluateRaw("=A1", grids)).toBeNaN();
    expect(cellDisplay("=A1", grids)).toBe("#ERROR!");
  });

  it("siklus lintas lembar → NaN", () => {
    const grids = twoSheets([["=Sheet2!B1"]], [["=Sheet1!A1"]]);
    expect(evaluateRaw("=Sheet2!B1", grids, 0)).toBeNaN();
  });
});

describe("cellDisplay — format angka & tanggal", () => {
  it("tanpa format: fmtNumber rapi (integer tanpa desimal)", () => {
    const grids = [g([])];
    expect(cellDisplay("3.14159", grids)).toBe("3.14159");
    expect(cellDisplay("42", grids)).toBe("42");
    expect(cellDisplay("0.5", grids)).toBe("0.5");
  });

  it("desimal & persen", () => {
    const grids = [g([])];
    expect(cellDisplay("3.14159", grids, 0, "0.00")).toBe("3.14");
    expect(cellDisplay("0.5", grids, 0, "0.0%")).toBe("50.0%");
  });

  it("pemisah ribuan (termasuk negatif)", () => {
    const grids = [g([])];
    expect(cellDisplay("1234567", grids, 0, "#,##0")).toBe("1,234,567");
    expect(cellDisplay("-1234567.5", grids, 0, "#,##0")).toBe("-1,234,568");
  });

  it("format tanggal dd/mm/yyyy dan dd/mm/yyyy hh:mm (serial 0 = 30/12/1899)", () => {
    const grids = [g([])];
    expect(cellDisplay("0", grids, 0, "dd/mm/yyyy")).toBe("30/12/1899");
    expect(cellDisplay("0.5", grids, 0, "dd/mm/yyyy hh:mm")).toBe(
      "30/12/1899 12:00"
    );
    expect(cellDisplay("=TODAY()", grids, 0, "dd/mm/yyyy")).toMatch(
      /^\d{2}\/\d{2}\/\d{4}$/
    );
  });

  it("teks tetap teks; format general = tanpa format", () => {
    const grids = [g([])];
    expect(cellDisplay("halo", grids, 0, "0.00")).toBe("halo");
    expect(cellDisplay("1.5", grids, 0, "general")).toBe("1.5");
  });
});

describe("colHeader & buildCsv", () => {
  it("colHeader: A, Z, AA, L", () => {
    expect(colHeader(0)).toBe("A");
    expect(colHeader(25)).toBe("Z");
    expect(colHeader(26)).toBe("AA");
    expect(colHeader(11)).toBe("L");
  });

  it("CSV: BOM + CRLF, nilai tampilan ter-format, koma/kutip ter-escape", () => {
    const grids = [g([["=1+1", 'a"b,c'], ["3", "4"]])];
    const csv = buildCsv(grids, 0);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain("2,"); // =1+1 → "2"
    expect(csv).toContain('"a""b,c"'); // koma & kutip → dikutip + ganda
    expect(csv.includes("\r\n")).toBe(true); // dua baris → CRLF
  });

  it("CSV: lembar kosong → BOM saja", () => {
    expect(buildCsv([g([])], 0)).toBe("\uFEFF");
  });

  it("parseCsv: membaca raw CSV, delimiter titik-koma, escaped quotes, multiline", () => {
    const rawCsv = 'Nama,Umur,Catatan\r\n"Budi, S.Kom",28,"Pernah berkata: ""Halo"""\r\nSiti,24,Aktif';
    const parsed = parseCsv(rawCsv);
    expect(parsed).toEqual([
      ["Nama", "Umur", "Catatan"],
      ["Budi, S.Kom", "28", 'Pernah berkata: "Halo"'],
      ["Siti", "24", "Aktif"],
    ]);

    const semicolonCsv = "Produk;Harga;Stok\nKertas A4;50000;10";
    expect(parseCsv(semicolonCsv)).toEqual([
      ["Produk", "Harga", "Stok"],
      ["Kertas A4", "50000", "10"],
    ]);
  });

  it("parseCsv: separator di dalam quote tak dihitung & sel dikutip tak di-trim", () => {
    // Koma di dalam quote baris pertama lebih banyak dari titik-koma
    // pemisah sebenarnya - detektor lama memilih koma (salah).
    const semiQuoted =
      '"Nama, Lengkap";Catatan\n"Budi, S.Kom, Jakarta, Indonesia";"  aktif  "';
    expect(parseCsv(semiQuoted)).toEqual([
      ["Nama, Lengkap", "Catatan"],
      ["Budi, S.Kom, Jakarta, Indonesia", "  aktif  "],
    ]);
    // Sebaliknya: koma pemisah, titik-koma di dalam quote diabaikan.
    const commaQuoted = 'A,B\n"x;y;z",2';
    expect(parseCsv(commaQuoted)).toEqual([
      ["A", "B"],
      ["x;y;z", "2"],
    ]);
    // Sel tak dikutip tetap di-trim seperti sebelumnya.
    expect(parseCsv(" A , B \n 1 , 2 ")).toEqual([
      ["A", "B"],
      ["1", "2"],
    ]);
  });
});

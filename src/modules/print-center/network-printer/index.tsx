import { useEffect, useRef, useState } from "react";
import { loadPrinters, savePrinters, type Printer } from "./printerStorage";
import {
  buildGetPrinterAttributesPacket,
  buildPrintJobPacket,
  parseIppResponse,
} from "./ippProtocol";
import { recordPrint } from "../../print-history/printHistoryStorage";
import {
  createQzClient,
  escposText,
  QZ_URL,
  type QzClient,
  type QzState,
} from "../qz-tray/qzClient";
import "../../photo-studio/shared/style.css";
import "../qz-tray/style.css"; // .qz-status / .qz-dot untuk panel QZ
import "./style.css";

interface Job {
  id: string;
  printerId: string;
  doc: string;
  createdAt: string;
  status: "antre" | "mengirim" | "berhasil" | "gagal" | "tidak-terverifikasi";
  note?: string;
}

export default function NetworkPrinterPage() {
  // Dibaca sekali saat mount; flag kunci dipakai untuk mencegah build lama
  // menimpa data yang ditulis versi aplikasi lebih baru.
  const [printersLoad] = useState(loadPrinters);
  const [printers, setPrinters] = useState<Printer[]>(printersLoad.printers);
  const [name, setName] = useState("");
  const [host, setHost] = useState("192.168.1.100");
  const [port, setPort] = useState(631);
  const [path, setPath] = useState("/ipp/print");
  const [jobs, setJobs] = useState<Job[]>([]);
  const [docText, setDocText] = useState("Halo dari Printifya — Network Printer.");
  const [checking, setChecking] = useState<string | null>(null);
  const [statusMap, setStatusMap] = useState<Record<string, string>>({});
  const [error, setError] = useState("");

  // Koneksi QZ Tray (jalur cetak otomatis pertama; fallback: IPP → PDF).
  const [qzState, setQzState] = useState<QzState>("idle");
  const [qzMsg, setQzMsg] = useState("QZ Tray belum terhubung.");
  const [qzPrinters, setQzPrinters] = useState<string[]>([]);
  const [qzPrinter, setQzPrinter] = useState("");
  const clientRef = useRef<QzClient | null>(null);
  if (!clientRef.current) {
    clientRef.current = createQzClient({
      onState: (s, m) => {
        setQzState(s);
        setQzMsg(m);
      },
      onLog: () => undefined,
      onPrinters: (list) => {
        setQzPrinters(list);
        setQzPrinter((prev) => (list.includes(prev) ? prev : list[0] ?? ""));
      },
    });
  }
  const qzClient = clientRef.current;

  // Laporkan kondisi data tersimpan (sekali saat mount). Kondisi ini juga
  // memblokir penulisan lewat `printersLoad.locked`.
  useEffect(() => {
    if (printersLoad.locked) {
      setError(
        "Daftar printer dibuat oleh versi aplikasi yang lebih baru. Perbarui aplikasi sebelum mengubahnya agar data tidak tertimpa."
      );
      return;
    }
    if (printersLoad.unreadable) {
      setError("Daftar printer tersimpan tidak dapat dibaca.");
      return;
    }
    if (printersLoad.dropped > 0) {
      setError(
        `${printersLoad.dropped} entri printer rusak (host/port tidak valid) dilewati.`
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Efek ini berjalan saat mount juga. Tanpa penjaga `savedOnce`, daftar kosong
  // hasil baca yang gagal (versi lebih baru / tidak terbaca) langsung menimpa
  // data tersimpan — itu skenario kehilangan data yang dicegah modul ini.
  const savedOnce = useRef(false);
  useEffect(() => {
    if (!savedOnce.current) {
      savedOnce.current = true;
      return;
    }
    if (printersLoad.locked) return;
    const result = savePrinters(printers);
    if (!result.ok) {
      setError(
        result.reason === "quota"
          ? "Daftar printer tidak tersimpan: penyimpanan perangkat penuh."
          : "Daftar printer tidak tersimpan: penyimpanan tidak tersedia."
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [printers]);

  useEffect(() => () => qzClient.disconnect(), [qzClient]);

  const addPrinter = () => {
    setError("");
    if (printersLoad.locked) {
      setError(
        "Daftar printer dibuat oleh versi aplikasi yang lebih baru. Perbarui aplikasi sebelum mengubahnya."
      );
      return;
    }
    if (!name.trim() || !host.trim()) {
      setError("Nama dan host/IP printer wajib diisi.");
      return;
    }
    const p: Printer = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: name.trim(),
      host: host.trim(),
      port: Number(port) || 631,
      path: path.trim() || "/ipp/print",
    };
    setPrinters((prev) => [...prev, p]);
    setName("");
    setError("");
  };

  const removePrinter = (id: string) => {
    if (printersLoad.locked) {
      setError(
        "Daftar printer dibuat oleh versi aplikasi yang lebih baru. Perbarui aplikasi sebelum mengubahnya."
      );
      return;
    }
    setPrinters((prev) => prev.filter((p) => p.id !== id));
    setJobs((prev) => prev.filter((j) => j.printerId !== id));
  };

  /** Uji koneksi ke endpoint IPP printer menggunakan IPP Get-Printer-Attributes packet */
  const checkPrinter = async (p: Printer) => {
    setChecking(p.id);
    setStatusMap((m) => ({ ...m, [p.id]: "Memeriksa IPP…" }));
    const url = `http://${p.host}:${p.port}${p.path}`;
    const printerUri = `ipp://${p.host}:${p.port}${p.path}`;
    const packet = buildGetPrinterAttributesPacket({
      printerUri,
      requestId: 1,
      requestedAttributes: ["printer-state", "printer-is-accepting-jobs"],
    });

    let detailMsg = "";

    try {
      // Coba fetch normal (CORS) dulu untuk printer yang mengizinkan Web IPP.
      // AbortController + timeout baru per percobaan (yang lama mungkin sudah
      // abort — sinyal yang sama tidak bisa dipakai ulang).
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 4000);
      try {
        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/ipp" },
          body: packet.buffer as ArrayBuffer,
          signal: ctrl.signal,
        });
        if (res.ok) {
          const buf = await res.arrayBuffer();
          try {
            const parsed = parseIppResponse(buf);
            detailMsg = `IPP Aktif (${parsed.statusMessage})`;
          } catch {
            detailMsg = "Printer merespons HTTP OK";
          }
        } else {
          detailMsg = `HTTP Error ${res.status}`;
        }
      } finally {
        clearTimeout(t);
      }
    } catch {
      // Jika diblokir oleh CORS browser (kondisi umum IPP lintas asal di client-side),
      // uji konektivitas via mode no-cors dengan biner paket IPP yang sama.
      // Respons no-cors selalu opaque (resolve tanpa isi) — itu BUKAN bukti
      // printer merespons, jadi hasilnya "tidak terverifikasi", bukan terjangkau.
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 4000);
      try {
        await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/ipp" },
          body: packet.buffer as ArrayBuffer,
          signal: ctrl.signal,
          mode: "no-cors",
        });
        detailMsg =
          "Tidak terverifikasi — respons diblokir CORS; printer mungkin merespons";
      } catch {
        detailMsg = "Tidak terjangkau — periksa alamat/port atau firewall";
      } finally {
        clearTimeout(t);
      }
    }
    setStatusMap((m) => ({ ...m, [p.id]: detailMsg }));
    setChecking(null);
  };

  const queueJob = (printerId: string) => {
    setError("");
    if (!docText.trim()) {
      setError("Isi teks dokumen dulu.");
      return;
    }
    const job: Job = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      printerId,
      doc: docText.trim().slice(0, 60),
      createdAt: new Date().toLocaleTimeString("id-ID"),
      status: "antre",
    };
    setJobs((prev) => [job, ...prev]);
    void sendJob(job);
  };

  /** Rute cetak otomatis: QZ Tray (bila terhubung) → IPP heuristik → PDF. */
  const sendJob = async (job: Job) => {
    const p = printers.find((x) => x.id === job.printerId);
    if (!p) return;
    setJobs((prev) =>
      prev.map((j) => (j.id === job.id ? { ...j, status: "mengirim" } : j))
    );

    // 1) QZ Tray terhubung → cetak raw (ESC/POS) ke printer QZ terpilih.
    if (qzClient.isOpen() && qzPrinter) {
      try {
        await qzClient.printRaw(
          qzPrinter,
          escposText("PRINTIFYA - NETWORK PRINTER", job.doc)
        );
        setJobs((prev) =>
          prev.map((j) =>
            j.id === job.id
              ? {
                  ...j,
                  status: "berhasil",
                  note: `Dicetak via QZ Tray → "${qzPrinter}" (raw ESC/POS).`,
                }
              : j
          )
        );
        // Jalur raw ESC/POS tidak memakai konsep ukuran kertas, jadi labelnya
        // "ESC/POS" supaya riwayat tidak menyebut kertas yang tidak dipakai.
        recordPrint({ name: p.name, paperSize: "ESC/POS", ok: true });
        return;
      } catch (e) {
        // QZ gagal saat mengirim → lanjut ke jalur berikutnya.
        setJobs((prev) =>
          prev.map((j) =>
            j.id === job.id
              ? { ...j, note: `QZ Tray gagal (${e instanceof Error ? e.message : e}) — coba IPP.` }
              : j
          )
        );
      }
    }

    // 2) IPP nyata: bangun paket biner IPP Print-Job
    try {
      const printerUri = `ipp://${p.host}:${p.port}${p.path}`;
      const docBytes = new TextEncoder().encode(job.doc);
      const ippPacket = buildPrintJobPacket({
        printerUri,
        documentData: docBytes,
        jobName: `Job #${job.id.slice(-4)}`,
        mimeType: "text/plain",
      });

      const url = `http://${p.host}:${p.port}${p.path}`;
      let success = false;
      // no-cors opaque: paket mungkin terkirim tapi tak bisa diverifikasi —
      // jangan ditandai berhasil dan jangan dicatat sebagai delivered.
      let unverified = false;
      let note = "";

      try {
        // AbortController + timeout baru per percobaan (yang lama mungkin
        // sudah abort — sinyal yang sama tidak bisa dipakai ulang).
        const ctrl = new AbortController();
        const t = setTimeout(() => ctrl.abort(), 5000);
        try {
          const res = await fetch(url, {
            method: "POST",
            headers: { "Content-Type": "application/ipp" },
            body: ippPacket.buffer as ArrayBuffer,
            signal: ctrl.signal,
          });
          if (res.ok) {
            const buf = await res.arrayBuffer();
            try {
              const parsed = parseIppResponse(buf);
              success = parsed.statusCode === 0x0000;
              note = `Dikirim via IPP (Status: ${parsed.statusMessage}).`;
            } catch {
              // Printer sudah menerima job (HTTP OK), tetapi respons IPP-nya
              // tidak terbaca. Jangan lempar ke fallback no-cors: paket yang
              // sama akan terkirim ulang dan job tercetak ganda.
              unverified = true;
              note =
                "Job terkirim (HTTP OK) tetapi respons IPP tidak terbaca — status cetak tidak dapat dipastikan.";
            }
          } else {
            note = `Gagal mengirim ke IPP (HTTP ${res.status}).`;
          }
        } finally {
          clearTimeout(t);
        }
      } catch {
        // Fallback CORS browser: coba pengiriman blind via no-cors
        const ctrl = new AbortController();
        const t = setTimeout(() => ctrl.abort(), 5000);
        try {
          await fetch(url, {
            method: "POST",
            headers: { "Content-Type": "application/ipp" },
            body: ippPacket.buffer as ArrayBuffer,
            signal: ctrl.signal,
            mode: "no-cors",
          });
          unverified = true;
          note =
            "Tidak terverifikasi — respons diblokir CORS; printer mungkin menerima paket IPP (mode no-cors browser).";
        } catch {
          success = false;
          note = "Gagal menjangkau host IPP. Gunakan fallback Ekspor PDF.";
        } finally {
          clearTimeout(t);
        }
      }

      setJobs((prev) =>
        prev.map((j) =>
          j.id === job.id
            ? {
                ...j,
                status: unverified
                  ? "tidak-terverifikasi"
                  : success
                    ? "berhasil"
                    : "gagal",
                note,
              }
            : j
        )
      );
      // Hasil tak terverifikasi tidak dicatat sebagai berhasil/delivered.
      if (!unverified) {
        recordPrint({ name: p.name, paperSize: "A4", ok: success });
      }
      return;
    } catch {
      // Abaikan error format IPP
    }
  };

  /** Fallback nyata: ekspor isi job sebagai PDF (unduhan) — selalu berfungsi. */
  const fallbackPdf = (job: Job) => {
    // ponytail: jspdf dimuat saat dipakai; unduhan muncul setelah chunk siap.
    import("jspdf").then(({ jsPDF }) => {
      const doc = new jsPDF({ unit: "mm", format: "a4" });
      doc.setFont("times", "normal");
      doc.setFontSize(12);
      const lines = doc.splitTextToSize(job.doc, 170);
      doc.text(lines, 20, 30);
      doc.save(`job-${job.id.slice(-4)}.pdf`);
    });
  };

  const removeJob = (id: string) => {
    setJobs((prev) => prev.filter((j) => j.id !== id));
  };

  return (
    <div className="np-page">
      <header className="module-header">
        <span className="module-icon">🌐</span>
        <div>
          <h1>Network Printer</h1>
          <p>
            Kelola printer jaringan (IPP) dan antrean job cetak. Rute otomatis:{" "}
            <strong>QZ Tray</strong> (raw ESC/POS bila terhubung) → IPP{" "}
            <em>no-cors</em> (heuristik) → fallback ekspor PDF yang selalu
            berfungsi.
          </p>
        </div>
      </header>

      <div className="np-grid">
        <section className="panel np-qz">
          <div className="archive-head">
            <h2>🔌 Cetak via QZ Tray (otomatis)</h2>
            <div className={`qz-status qz-${qzState}`}>
              <span className="qz-dot" />
              <div>
                <strong>
                  {qzState === "connected"
                    ? "Terhubung"
                    : qzState === "connecting"
                      ? "Menghubung…"
                      : qzState === "error"
                        ? "Gagal"
                        : "Terputus"}
                </strong>
                <p>{qzMsg}</p>
              </div>
            </div>
          </div>
          <div className="np-qz-row">
            {qzState !== "connected" ? (
              <button
                type="button"
                className="btn btn-primary"
                onClick={qzClient.connect}
                disabled={qzState === "connecting"}
              >
                🔌 Hubungkan QZ Tray
              </button>
            ) : (
              <button type="button" className="btn" onClick={qzClient.disconnect}>
                ⏹️ Putuskan
              </button>
            )}
            <label className="np-field np-field-inline">
              <span>Printer QZ tujuan</span>
              <select
                className="tool-select"
                value={qzPrinter}
                onChange={(e) => setQzPrinter(e.target.value)}
              >
                {qzPrinters.length === 0 ? (
                  <option value="">— belum ada printer —</option>
                ) : (
                  qzPrinters.map((p) => (
                    <option key={p} value={p}>{p}</option>
                  ))
                )}
              </select>
            </label>
          </div>
          <p className="hint">
            Bila QZ Tray terhubung, job antrean otomatis dicetak raw ke printer
            QZ terpilih ({QZ_URL}). Bila tidak, job dicoba lewat IPP dan — bila
            gagal — siap diunduh sebagai PDF (fallback).
          </p>
        </section>

        <section className="panel">
          <h2>Daftar Printer</h2>
          {printers.length === 0 ? (
            <p className="hint">Belum ada printer. Tambahkan printer IPP di bawah.</p>
          ) : (
            <ul className="np-list">
              {printers.map((p) => (
                <li key={p.id}>
                  <div className="np-item">
                    <div>
                      <strong>{p.name}</strong>
                      <span>
                        {p.host}:{p.port}
                        {p.path}
                      </span>
                      {statusMap[p.id] && <em>{statusMap[p.id]}</em>}
                    </div>
                    <div className="np-item-actions">
                      <button type="button" className="btn" disabled={checking === p.id} onClick={() => checkPrinter(p)}>
                        {checking === p.id ? "…" : "🔎 Cek"}
                      </button>
                      <button type="button" className="btn btn-primary" onClick={() => queueJob(p.id)}>
                        🖨️ Antre Job
                      </button>
                      <button type="button" className="btn np-del" title="Hapus printer" onClick={() => removePrinter(p.id)}>
                        🗑
                      </button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}

          <h2>Tambah Printer</h2>
          <div className="np-form">
            <label className="np-field">
              <span>Nama</span>
              <input type="text" value={name} placeholder="mis. Printer Ruang 1" onChange={(e) => setName(e.target.value)} />
            </label>
            <label className="np-field">
              <span>Host / IP</span>
              <input type="text" value={host} onChange={(e) => setHost(e.target.value)} />
            </label>
            <label className="np-field">
              <span>Port</span>
              <input type="number" value={port} onChange={(e) => setPort(Number(e.target.value) || 631)} />
            </label>
            <label className="np-field">
              <span>Jalur IPP</span>
              <input type="text" value={path} onChange={(e) => setPath(e.target.value)} />
            </label>
            <button type="button" className="btn btn-primary" onClick={addPrinter}>
              ➕ Tambah
            </button>
          </div>
          {error && <p className="error">{error}</p>}
          <p className="hint">
            💡 Printer tersimpan di localStorage modul ini. Port IPP standar:
            631 (bisa juga 80/443 dengan <code>https://</code>).
          </p>
        </section>

        <section className="panel">
          <h2>Antrean Job</h2>
          <label className="np-field">
            <span>Teks dokumen untuk job berikutnya</span>
            <textarea rows={3} value={docText} onChange={(e) => setDocText(e.target.value)} />
          </label>
          {jobs.length === 0 ? (
            <p className="hint">
              Belum ada job. Pilih printer lalu klik "Antre Job".
            </p>
          ) : (
            <ul className="np-jobs">
              {jobs.map((j) => (
                <li key={j.id}>
                  <div className="np-job">
                    <strong>
                      {j.doc} <span className={`job-badge job-${j.status}`}>{j.status}</span>
                    </strong>
                    <span>
                      {printers.find((p) => p.id === j.printerId)?.name ?? "?"} ·{" "}
                      {j.createdAt}
                    </span>
                    {j.note && <em>{j.note}</em>}
                    <div className="np-item-actions">
                      <button type="button" className="btn" onClick={() => fallbackPdf(j)} disabled={j.status === "mengirim"}>
                        ⬇️ Ekspor PDF (fallback)
                      </button>
                      <button type="button" className="btn np-del" onClick={() => removeJob(j.id)}>
                        🗑
                      </button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

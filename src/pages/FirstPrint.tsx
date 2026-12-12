import { useState } from "react";
import PasFotoWorkflow from "../modules/photo-studio/shared/PasFotoWorkflow";
import { PAS_FOTO_SIZES } from "../modules/photo-studio/shared/pasFotoPages";
import "./FirstPrint.css";

/** 3×4 default: ukuran pas foto paling umum. 2×3 & 4×6 tetap satu klik. */
const DEFAULT_SIZE = "3x4";
const SIZE_ORDER = ["3x4", "2x3", "4x6"];

/**
 * Alur cetak pertama (I01): satu halaman, satu alur — unggah → sesuaikan →
 * cetak. Mesin crop/pratinjau/cetaknya tetap `PasFotoWorkflow`; halaman ini
 * hanya menambah pemilih ukuran dan menghapus pintu keluar ke modul lain.
 */
export default function FirstPrint() {
  const [sizeId, setSizeId] = useState(DEFAULT_SIZE);
  const size = PAS_FOTO_SIZES[sizeId] ?? PAS_FOTO_SIZES[DEFAULT_SIZE];

  return (
    <div className="first-print">
      <header className="module-header">
        <span className="module-icon">⚡</span>
        <div>
          <h1>Cetak Cepat</h1>
          <p>Unggah foto, sesuaikan otomatis, lalu cetak — tanpa memilih modul.</p>
        </div>
      </header>

      <ol className="fp-steps" aria-label="Langkah cetak cepat">
        <li>1 · Unggah foto</li>
        <li>2 · Sesuaikan</li>
        <li>3 · Cetak</li>
      </ol>

      <div className="fp-size" role="group" aria-label="Ukuran pas foto">
        <span className="fp-size-label">Ukuran</span>
        {SIZE_ORDER.map((id) => {
          const s = PAS_FOTO_SIZES[id];
          return (
            <button
              key={id}
              type="button"
              className={`fp-size-btn${id === sizeId ? " active" : ""}`}
              aria-pressed={id === sizeId}
              onClick={() => setSizeId(id)}
            >
              {s.label}
              {id === DEFAULT_SIZE && <em>paling umum</em>}
            </button>
          );
        })}
      </div>

      <PasFotoWorkflow size={size} showHeader={false} simplified />
    </div>
  );
}

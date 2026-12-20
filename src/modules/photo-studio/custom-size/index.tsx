import { useEffect, useMemo, useState } from "react";
import PasFotoWorkflow from "../shared/PasFotoWorkflow";
import ResetPreferencesButton from "../../shared/ResetPreferencesButton";
import {
  clearCustomSize,
  loadCustomSize,
  saveCustomSize,
} from "./sizeStorage";
import type { PasFotoSize } from "../shared/pasFotoSize";
import "./style.css";

const clampNum = (raw: string, min: number, max: number) => {
  const n = Number(raw);
  if (Number.isNaN(n)) return min;
  return Math.min(max, Math.max(min, n));
};

/** Format angka cm agar rapi: 3 → "3", 2.5 → "2.5". */
const fmtCm = (n: number) => n.toFixed(2).replace(/\.?0+$/, "");

export default function CustomSizePage() {
  // Ukuran kustom — default dari localStorage, disimpan ulang setiap berubah.
  // Input disimpan sebagai teks mentah dan angka validnya diturunkan lewat
  // clamp: clamp langsung pada onChange menelan ketikan per digit (mis.
  // mengetik DPI "150" diawali "1" → langsung 72, lalu "0" → 600).
  const [widthRaw, setWidthRaw] = useState(() => String(loadCustomSize().widthCm));
  const [heightRaw, setHeightRaw] = useState(() => String(loadCustomSize().heightCm));
  const [dpiRaw, setDpiRaw] = useState(() => String(loadCustomSize().dpi));
  const widthCm = clampNum(widthRaw, 0.5, 30);
  const heightCm = clampNum(heightRaw, 0.5, 30);
  const dpi = clampNum(dpiRaw, 72, 600);

  useEffect(() => {
    saveCustomSize({ widthCm, heightCm, dpi });
  }, [widthCm, heightCm, dpi]);

  /** Reset ukuran kustom tersimpan ke default. */
  const handleResetPrefs = () => {
    clearCustomSize();
    setWidthRaw("3");
    setHeightRaw("4");
    setDpiRaw("300");
  };

  const size: PasFotoSize = useMemo(
    () => ({
      id: `custom-${fmtCm(widthCm)}-${fmtCm(heightCm)}-${dpi}`,
      title: "Custom Size",
      label: `${fmtCm(widthCm)} × ${fmtCm(heightCm)} cm`,
      description: "Ukuran cetak bebas sesuai input Anda.",
      icon: "📐",
      widthPx: Math.round((widthCm / 2.54) * dpi),
      heightPx: Math.round((heightCm / 2.54) * dpi),
      widthMm: Math.round(widthCm * 10),
      heightMm: Math.round(heightCm * 10),
      dpi,
      fileName: "custom-size",
    }),
    [widthCm, heightCm, dpi]
  );

  return (
    <div>
      <header className="module-header">
        <span className="module-icon">📐</span>
        <div>
          <h1>Custom Size</h1>
          <p>
            Tentukan ukuran cetak bebas: lebar, tinggi, dan DPI — sisanya
            mengikuti alur pas foto biasa.
          </p>
        </div>
      </header>

      <section className="panel custom-config">
        <div className="custom-fields">
          <label>
            Lebar (cm)
            <input
              type="number"
              min={0.5}
              max={30}
              step={0.1}
              value={widthRaw}
              onChange={(e) => setWidthRaw(e.target.value)}
              onBlur={(e) =>
                setWidthRaw(String(clampNum(e.target.value, 0.5, 30)))
              }
            />
          </label>
          <label>
            Tinggi (cm)
            <input
              type="number"
              min={0.5}
              max={30}
              step={0.1}
              value={heightRaw}
              onChange={(e) => setHeightRaw(e.target.value)}
              onBlur={(e) =>
                setHeightRaw(String(clampNum(e.target.value, 0.5, 30)))
              }
            />
          </label>
          <label>
            DPI
            <input
              type="number"
              min={72}
              max={600}
              step={1}
              value={dpiRaw}
              onChange={(e) => setDpiRaw(e.target.value)}
              onBlur={(e) =>
                setDpiRaw(String(clampNum(e.target.value, 72, 600)))
              }
            />
          </label>
        </div>
        <p className="custom-summary">
          📐 Hasil:{" "}
          <strong>
            {size.widthPx} × {size.heightPx} px
          </strong>{" "}
          @ {dpi} DPI — ukuran cetak {size.label}
        </p>
        <div className="custom-reset">
          <ResetPreferencesButton
            title="Hapus lebar/tinggi/DPI tersimpan modul ini"
            onReset={handleResetPrefs}
          />
        </div>
      </section>

      <PasFotoWorkflow size={size} showHeader={false} />
    </div>
  );
}

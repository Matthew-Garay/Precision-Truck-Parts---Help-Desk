/**
 * ModalEntradaInsumo.jsx
 *
 * Modal para registrar una ENTRADA de material (compra, reposición o devolución)
 * a un insumo del inventario. Usa el Modal compartido del sistema (mismo cierre,
 * foco y pie que el resto de las ventanas).
 *
 * Export default: ModalEntradaInsumo
 * Props: insumo, onClose, onSaved, onStockUpdate, T.
 * Endpoint: POST /api/solicitudes/insumos/:id/entrada
 *    (API_ROUTES.INSUMO_ENTRADA) con { cantidad, motivo, fecha }.
 * El backend suma el stock y deja el movimiento de tipo Entrada en el kardex
 *    en la misma transacción.
 *
 * @module client/components/Inventario/ModalEntradaInsumo
 * @requires react
 * @requires lucide-react
 * @requires ../../services/api-client.js
 * @requires ../Feedback.jsx
 * @requires ../Modal.jsx
 * @requires ../../utils/fechas.js
 * @requires ./PiezasSerie.jsx
 * @exports ModalEntradaInsumo (default)
 */
import { useState, useRef } from "react";
import { ArrowDownToLine } from "lucide-react";
import { apiFetch, API_ROUTES } from "../../services/api-client.js";
import { useToast } from "../Feedback.jsx";
import Modal from "../Modal.jsx";
import { FS } from "../../utils/tipografia.js";
import { ACCENT } from "../../utils/design-system.js";
import { fechaHoraLarga } from "../../utils/fechas.js";
import { leerSeries } from "./PiezasSerie.jsx";

const pad = (n) => String(n).padStart(2, "0");
/** Ahora mismo en hora local, con el formato de <input type="datetime-local">. */
const ahoraLocal = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

function Campo({ label, htmlFor, hint, children, textMuted, textFaint }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6, minWidth: 0 }}>
      <label htmlFor={htmlFor} style={{ fontSize: FS.secundario, fontWeight: 600, color: textMuted }}>
        {label}
      </label>
      {children}
      {hint && <span style={{ fontSize: FS.etiqueta, color: textFaint }}>{hint}</span>}
    </div>
  );
}

export default function ModalEntradaInsumo({ insumo, onClose, onSaved, onStockUpdate, T }) {
  const isDark = T?.isDark ?? false;
  const toast = useToast();
  const formRef = useRef(null);

  const border = isDark ? "rgba(255,255,255,0.10)" : "#dfe4ea";
  const textMain = T?.text ?? (isDark ? "#e2e8f0" : "#1a202c");
  const textMuted = T?.textMuted ?? (isDark ? "#9aa4b2" : "#64748b");
  const textFaint = T?.textFaint ?? (isDark ? "rgba(255,255,255,0.40)" : "#8a96a6");
  const inputBg = isDark ? "rgba(255,255,255,0.04)" : "#ffffff";

  const stockActual = Number(insumo?.stock) || 0;

  const [cantidad, setCantidad] = useState("2");
  // Insumo por pieza: cada pieza que llega trae su número de serie; la cantidad
  // es el número de series capturadas.
  const porPieza = Number(insumo?.control_serie) === 1;
  const [seriesTxt, setSeriesTxt] = useState("");
  const series = leerSeries(seriesTxt);
  const [motivo, setMotivo] = useState("");
  // Fecha y hora reales de la entrada (puede ser retroactiva).
  const [fecha, setFecha] = useState(ahoraLocal);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const piezas = porPieza ? series.length : Number(cantidad) || 0;

  // Foco visible con el acento del sistema; el fondo del campo no cambia.
  const inp = {
    background: inputBg,
    border: `1px solid ${border}`,
    borderRadius: 6,
    height: 36,
    padding: "0 10px",
    fontSize: FS.cuerpo,
    color: textMain,
    width: "100%",
    boxSizing: "border-box",
    outline: "none",
    colorScheme: isDark ? "dark" : "light",
    transition: "border-color 0.12s, box-shadow 0.12s",
  };
  const onFocus = (e) => {
    e.target.style.borderColor = ACCENT.base;
    e.target.style.boxShadow = `0 0 0 3px ${ACCENT.muted}`;
  };
  const onBlur = (e) => {
    e.target.style.borderColor = border;
    e.target.style.boxShadow = "none";
  };

  const onSubmit = async (e) => {
    e.preventDefault();
    if (porPieza && series.length === 0) { setError("Escribe el número de serie de cada pieza que llega."); return; }
    setSaving(true);
    setError("");
    try {
      const res = await apiFetch(API_ROUTES.INSUMO_ENTRADA(insumo?.id_insumo), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id_insumo: insumo?.id_insumo,
          cantidad: porPieza ? series.length : cantidad,
          ...(porPieza ? { series } : {}),
          motivo,
          fecha: fecha || null,
        }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => null);
        const det = Array.isArray(d?.errores) ? d.errores.map(x => x.message || x.mensaje).filter(Boolean).join(" · ") : "";
        throw new Error(det || d?.error || `HTTP ${res.status}`);
      }
      toast.success("Entrada registrada");
      onSaved?.();
      onStockUpdate?.();
      onClose();
    } catch (err) {
      setError(err.message);
      toast.error("Error al registrar entrada");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      T={T}
      title="Registrar entrada"
      subtitle={insumo?.nombre}
      icon={<ArrowDownToLine size={15} />}
      variant="success"
      maxWidth="460px"
      loading={saving}
      onClose={onClose}
      onConfirm={() => formRef.current?.requestSubmit()}
      confirmLabel="Registrar entrada"
    >
      <form ref={formRef} id="form-entrada" onSubmit={onSubmit} style={{ display: "flex", flexDirection: "column", gap: 18 }}>

        {/* Stock antes y después: lo que el usuario necesita ver antes de guardar */}
        <div style={{
          display: "grid", gridTemplateColumns: "1fr auto 1fr", alignItems: "center", gap: 12,
          padding: "12px 14px", borderRadius: 6, border: `1px solid ${border}`,
        }}>
          <div>
            <div style={{ fontSize: FS.etiqueta, color: textFaint }}>Stock actual</div>
            <div style={{ fontSize: FS.subtitulo, fontWeight: 700, color: textMain, fontVariantNumeric: "tabular-nums" }}>{stockActual}</div>
          </div>
          <span aria-hidden style={{ color: textFaint, fontSize: FS.enfasis }}>→</span>
          <div style={{ textAlign: "right" }}>
            <div style={{ fontSize: FS.etiqueta, color: textFaint }}>Al registrar</div>
            <div style={{ fontSize: FS.subtitulo, fontWeight: 700, color: "#15803d", fontVariantNumeric: "tabular-nums" }}>
              {stockActual + piezas}
              <span style={{ fontSize: FS.secundario, fontWeight: 600, color: textMuted, marginLeft: 4 }}>
                (+{piezas})
              </span>
            </div>
          </div>
        </div>

        {porPieza ? (
          <Campo label={`Números de serie · ${series.length} pieza${series.length !== 1 ? "s" : ""}`}
            htmlFor="fe-series" hint="Uno por renglón. Cada número cuenta como una pieza."
            textMuted={textMuted} textFaint={textFaint}>
            <textarea
              id="fe-series"
              rows={4}
              value={seriesTxt}
              onChange={(e) => setSeriesTxt(e.target.value)}
              placeholder={"5CD1234ABC\n5CD1234ABD"}
              style={{ ...inp, height: "auto", padding: "8px 10px", fontFamily: "monospace", resize: "vertical", lineHeight: 1.5 }}
              onFocus={onFocus}
              onBlur={onBlur}
            />
          </Campo>
        ) : (
          <Campo label="Cantidad" htmlFor="fe-cantidad" textMuted={textMuted} textFaint={textFaint}>
            <input
              id="fe-cantidad"
              type="number"
              min="1"
              step="1"
              value={cantidad}
              onChange={(e) => setCantidad(e.target.value)}
              placeholder="Ej. 25"
              style={{ ...inp, fontWeight: 600, fontVariantNumeric: "tabular-nums" }}
              onFocus={onFocus}
              onBlur={onBlur}
            />
          </Campo>
        )}

        <Campo label="Fecha y hora de entrada" htmlFor="fe-fecha" textMuted={textMuted} textFaint={textFaint}
          hint={fecha ? fechaHoraLarga(fecha) : undefined}>
          <input
            id="fe-fecha"
            type="datetime-local"
            lang="es-MX"
            value={fecha}
            max={ahoraLocal()}
            onChange={(e) => setFecha(e.target.value)}
            style={inp}
            onFocus={onFocus}
            onBlur={onBlur}
          />
        </Campo>

        <Campo label="Motivo o folio de compra" htmlFor="fe-motivo"
          hint="Opcional. Por ejemplo: factura, devolución o donación."
          textMuted={textMuted} textFaint={textFaint}>
          <input
            id="fe-motivo"
            type="text"
            maxLength={500}
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
            placeholder="Compra, devolución, donación…"
            style={inp}
            onFocus={onFocus}
            onBlur={onBlur}
          />
        </Campo>

        <p style={{ margin: 0, fontSize: FS.etiqueta, lineHeight: 1.5, color: textFaint }}>
          La ruta del material (de qué sucursal sale y a qué llega) se define en la solicitud del insumo, no al capturar la entrada.
        </p>

        {error && (
          <p role="alert" style={{
            margin: 0, padding: "8px 12px", borderRadius: 6,
            fontSize: FS.cuerpo, fontWeight: 500, color: "#b91c1c",
            background: isDark ? "rgba(220,38,38,0.10)" : "#fef2f2",
            border: `1px solid ${isDark ? "rgba(220,38,38,0.25)" : "#fecaca"}`,
          }}>
            {error}
          </p>
        )}
      </form>
    </Modal>
  );
}

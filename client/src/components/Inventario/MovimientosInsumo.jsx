/**
 * MovimientosInsumo.jsx — Movimientos de UN insumo: entradas y salidas.
 *
 * Se abre desde el detalle del insumo (ModalDetalleInsumo) con el botón
 * "Ver movimientos". Por cada movimiento muestra:
 *   - Fecha y hora.
 *   - Tipo (entrada o salida) y cantidad.
 *   - Folio: el de la salida interna (SAL-…) o el de la solicitud (SOL-…).
 *   - Quién lo registró.
 *   - A quién se entregó (en las salidas).
 *   - Existencias antes y después.
 *
 * Usa GET /api/solicitudes/insumos/:id/movimientos (solo administración).
 *
 * @module client/components/Inventario/MovimientosInsumo
 */
import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { apiFetch } from "../../services/api-client.js";
import { FS } from "../../utils/tipografia.js";
import { fechaHora } from "../../utils/fechas.js";

const PAGINA = 50;
const COLOR_TIPO = { Entrada: "#16a34a", Salida: "#dc2626", Ajuste: "#d97706" };

export default function MovimientosInsumo({ idInsumo, nombreInsumo, onClose }) {
  const [filas, setFilas]         = useState(null);
  const [error, setError]         = useState("");
  const [hayMas, setHayMas]       = useState(false);
  const [cargandoMas, setCargandoMas] = useState(false);

  const pedir = (offset) =>
    apiFetch(`/api/solicitudes/insumos/${idInsumo}/movimientos?limite=${PAGINA}&offset=${offset}`)
      .then(r => (r.ok ? r.json() : Promise.reject(new Error("No se pudieron cargar los movimientos"))))
      .then(d => (Array.isArray(d) ? d : []));

  useEffect(() => {
    let vivo = true;
    pedir(0)
      .then(d => { if (vivo) { setFilas(d); setHayMas(d.length === PAGINA); } })
      .catch(e => { if (vivo) setError(e.message); });
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idInsumo]);

  const cargarMas = () => {
    if (!filas || cargandoMas) return;
    setCargandoMas(true);
    pedir(filas.length)
      .then(d => { setFilas(prev => [...(prev || []), ...d]); setHayMas(d.length === PAGINA); })
      .catch(e => setError(e.message))
      .finally(() => setCargandoMas(false));
  };

  // Escape cierra la vista.
  useEffect(() => {
    const k = (e) => { if (e.key === "Escape") onClose?.(); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);

  const celda = { padding: "8px 10px", fontSize: FS.enfasis, color: "#0F172A", verticalAlign: "top", whiteSpace: "nowrap" };
  const encabezado = { ...celda, fontSize: FS.secundario, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.06em", color: "#475569", background: "#F8FAFC", textAlign: "left", position: "sticky", top: 0 };

  return (
    <div role="dialog" aria-modal="true" aria-label={`Movimientos de ${nombreInsumo}`}
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose?.(); }}
      style={{ position: "fixed", inset: 0, zIndex: 1150, background: "rgba(0,0,0,0.55)", display: "flex", alignItems: "center", justifyContent: "center", padding: "16px" }}>
      <div style={{ width: "100%", maxWidth: "960px", maxHeight: "90vh", background: "#fff", borderRadius: "14px", display: "flex", flexDirection: "column", overflow: "hidden", boxShadow: "0 20px 60px rgba(0,0,0,0.35)" }}>
        <header style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px", padding: "14px 18px", borderBottom: "1px solid #E2E8F0" }}>
          <div style={{ minWidth: 0 }}>
            <p style={{ margin: 0, fontSize: FS.etiqueta, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: "#F47920" }}>Movimientos</p>
            <h2 style={{ margin: "2px 0 0", fontSize: FS.subtitulo, fontWeight: 700, color: "#0F172A", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{nombreInsumo}</h2>
          </div>
          <button type="button" onClick={onClose} aria-label="Cerrar movimientos"
            style={{ width: "34px", height: "34px", display: "flex", alignItems: "center", justifyContent: "center", borderRadius: "8px", border: "1px solid #E2E8F0", background: "#fff", cursor: "pointer", flexShrink: 0 }}>
            <X size={16} />
          </button>
        </header>

        <div style={{ overflow: "auto", flex: 1, minHeight: 0 }}>
          {error && <p role="alert" style={{ margin: "14px 18px", color: "#dc2626", fontSize: FS.enfasis }}>{error}</p>}
          {!error && filas === null && <p style={{ margin: "18px", color: "#64748B", fontSize: FS.enfasis }}>Cargando movimientos…</p>}
          {filas && filas.length === 0 && <p style={{ margin: "18px", color: "#64748B", fontSize: FS.enfasis }}>Este insumo aún no tiene movimientos.</p>}
          {filas && filas.length > 0 && (
            <div style={{ overflowX: "auto", WebkitOverflowScrolling: "touch" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", minWidth: "720px" }}>
                <thead>
                  <tr>
                    <th style={encabezado}>Fecha</th>
                    <th style={encabezado}>Tipo</th>
                    <th style={{ ...encabezado, textAlign: "right" }}>Cantidad</th>
                    <th style={encabezado}>Folio</th>
                    <th style={encabezado}>Registró</th>
                    <th style={encabezado}>Entregado a</th>
                    <th style={{ ...encabezado, textAlign: "right" }}>Existencias</th>
                  </tr>
                </thead>
                <tbody>
                  {filas.map(m => {
                    const color = COLOR_TIPO[m.tipo] ?? "#475569";
                    const folio = m.folio_salida || m.folio_solicitud || "—";
                    return (
                      <tr key={m.id_movimiento} style={{ borderTop: "1px solid #EEF2F6" }}>
                        <td style={celda}>{fechaHora(m.fecha)}</td>
                        <td style={celda}>
                          <span style={{ color, fontWeight: 700, fontSize: FS.secundario, textTransform: "uppercase" }}>{m.tipo}</span>
                        </td>
                        <td style={{ ...celda, textAlign: "right", fontWeight: 700, color, fontVariantNumeric: "tabular-nums" }}>
                          {m.tipo === "Salida" ? "−" : m.tipo === "Entrada" ? "+" : ""}{m.cantidad}
                        </td>
                        <td style={{ ...celda, fontFamily: "'JetBrains Mono','Courier New',monospace", fontWeight: 600 }}>{folio}</td>
                        <td style={celda}>{m.nombre_empleado || "—"}</td>
                        <td style={celda}>{m.tipo === "Salida" ? (m.nombre_solicitante || m.destino_texto || "—") : "—"}</td>
                        <td style={{ ...celda, textAlign: "right", fontVariantNumeric: "tabular-nums", color: "#475569" }}>
                          {m.stock_anterior ?? "—"} → {m.stock_nuevo ?? "—"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {hayMas && (
            <div style={{ padding: "12px", textAlign: "center" }}>
              <button type="button" onClick={cargarMas} disabled={cargandoMas}
                style={{ padding: "8px 16px", borderRadius: "8px", border: "1px solid #F47920", background: "#fff", color: "#F47920", fontWeight: 600, fontSize: FS.enfasis, cursor: cargandoMas ? "default" : "pointer" }}>
                {cargandoMas ? "Cargando…" : "Cargar más"}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

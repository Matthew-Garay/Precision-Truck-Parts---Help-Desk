/**
 * HistorialInsumo.jsx — Historial de movimientos de UN insumo (solo administración).
 *
 * Por cada movimiento muestra cuándo ocurrió, qué tipo fue, la cantidad, el
 * stock antes y después, y la referencia (folio de solicitud o salida, o motivo).
 * Usa GET /api/solicitudes/insumos/:id/movimientos, que es solo para admin.
 *
 * @module client/components/Inventario/HistorialInsumo
 */
import { useEffect, useState } from "react";
import { apiFetch } from "../../services/api-client.js";
import { FS } from "../../utils/tipografia.js";
import { fechaHora } from "../../utils/fechas.js";

const COLOR_TIPO = { Entrada: "#16a34a", Salida: "#dc2626", Ajuste: "#d97706" };
const PAGINA = 50;

export default function HistorialInsumo({ idInsumo }) {
  const [filas, setFilas] = useState(null);
  const [error, setError] = useState("");
  const [hayMas, setHayMas] = useState(false);
  const [cargandoMas, setCargandoMas] = useState(false);

  // Página de movimientos en orden de captura (más recientes primero).
  const pedir = (offset) =>
    apiFetch(`/api/solicitudes/insumos/${idInsumo}/movimientos?limite=${PAGINA}&offset=${offset}`)
      .then(r => (r.ok ? r.json() : Promise.reject(new Error("No se pudo cargar el historial"))))
      .then(d => (Array.isArray(d) ? d : []));

  useEffect(() => {
    let vivo = true;
    setFilas(null);
    setError("");
    setHayMas(false);
    pedir(0)
      .then(lista => { if (vivo) { setFilas(lista); setHayMas(lista.length === PAGINA); } })
      .catch(e => { if (vivo) setError(e.message || "No se pudo cargar el historial"); });
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idInsumo]);

  const cargarMas = () => {
    if (cargandoMas || !filas) return;
    setCargandoMas(true);
    pedir(filas.length)
      .then(lista => {
        setFilas(prev => [...(prev || []), ...lista]);
        setHayMas(lista.length === PAGINA);
      })
      .catch(e => setError(e.message || "No se pudo cargar el historial"))
      .finally(() => setCargandoMas(false));
  };

  return (
    <section aria-label="Historial de movimientos" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <h3 style={{ margin: 0, fontSize: FS.etiqueta, fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.08em", opacity: 0.75 }}>
        Historial de movimientos
      </h3>

      {error && <p role="alert" style={{ margin: 0, fontSize: FS.cuerpo, color: "#dc2626" }}>{error}</p>}
      {!error && filas === null && <p style={{ margin: 0, fontSize: FS.cuerpo, opacity: 0.6 }}>Cargando…</p>}
      {!error && filas && filas.length === 0 && (
        <p style={{ margin: 0, fontSize: FS.cuerpo, opacity: 0.6 }}>Este insumo todavía no tiene movimientos.</p>
      )}

      {!error && filas && filas.length > 0 && (
        <ol style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 6 }}>
          {filas.map(m => {
            const signo = m.tipo === "Entrada" ? "+" : m.tipo === "Salida" ? "−" : (m.stock_nuevo >= m.stock_anterior ? "+" : "−");
            return (
              <li key={m.id_movimiento}
                style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) auto", gap: "4px 10px", padding: "8px 10px", borderRadius: 8, border: "1px solid rgba(127,127,127,0.25)" }}>
                <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8, minWidth: 0 }}>
                  <span style={{ fontSize: FS.cuerpo, fontWeight: 700, opacity: 0.85, whiteSpace: "nowrap" }}>{fechaHora(m.fecha)}</span>
                  <span style={{ fontSize: FS.etiqueta, fontWeight: 800, color: COLOR_TIPO[m.tipo] || "inherit", textTransform: "uppercase" }}>{m.tipo}</span>
                </div>
                <div style={{ fontSize: FS.cuerpo, fontWeight: 800, fontVariantNumeric: "tabular-nums", textAlign: "right" }}>
                  {signo}{m.cantidad}
                </div>
                <div style={{ gridColumn: "1 / -1", display: "flex", flexWrap: "wrap", gap: "2px 12px", fontSize: FS.cuerpo, opacity: 0.85 }}>
                  <span style={{ fontVariantNumeric: "tabular-nums" }}>Stock: {m.stock_anterior} → {m.stock_nuevo}</span>
                  {m.nombre_solicitante && <span>Pidió: <strong>{m.nombre_solicitante}</strong></span>}
                  {m.nombre_empleado && <span>Registró: <strong>{m.nombre_empleado}</strong></span>}
                  {m.uso === "soporte_interno" && <span style={{ fontWeight: 700 }}>Consumo interno de soporte</span>}
                  {(m.folio_salida || m.folio_solicitud) && (
                    <span style={{ fontFamily: "monospace", fontWeight: 700, padding: "1px 6px", borderRadius: 4, border: "1px solid rgba(127,127,127,0.35)" }}>
                      Folio {m.folio_salida || m.folio_solicitud}
                    </span>
                  )}
                  {m.motivo && <span style={{ minWidth: 0, overflowWrap: "anywhere" }}>{m.motivo}</span>}
                </div>
              </li>
            );
          })}
        </ol>
      )}

      {!error && hayMas && (
        <button type="button" onClick={cargarMas} disabled={cargandoMas}
          style={{ alignSelf: "center", padding: "6px 14px", borderRadius: 6, border: "1px solid rgba(127,127,127,0.4)",
            background: "transparent", color: "inherit", fontSize: FS.cuerpo, fontWeight: 700,
            cursor: cargandoMas ? "wait" : "pointer", opacity: cargandoMas ? 0.6 : 1 }}>
          {cargandoMas ? "Cargando…" : "Cargar más movimientos"}
        </button>
      )}
    </section>
  );
}

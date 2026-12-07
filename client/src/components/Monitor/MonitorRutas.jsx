/**
 * MonitorRutas.jsx — Rutas de la API más usadas o más lentas: llamadas,
 * tiempo p95 y errores. Un p95 mayor a 500 ms se marca en ámbar.
 *
 * @module client/components/Monitor/MonitorRutas
 */
import { useState } from "react";
import { ListTree } from "lucide-react";
import { Panel } from "./MonitorPrimitivos.jsx";
import { AVISO, ERROR } from "./monitor-utils.js";
import { FS } from "../../utils/tipografia.js";

export default function MonitorRutas({ T, rutas }) {
  const [vista, setVista] = useState("uso");
  const lista = rutas?.[vista] ?? [];
  const celda = { padding: "6px 10px", fontSize: FS.cuerpo, borderBottom: `1px solid ${T.border}`, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" };
  const th = { ...celda, fontSize: FS.etiqueta, fontWeight: 700, color: T.textMuted, textAlign: "left", background: T.surfaceAlt };
  const pestana = (v, txt) => (
    <button key={v} type="button" role="tab" aria-selected={vista === v} onClick={() => setVista(v)}
      style={{ padding: "2px 9px", fontSize: FS.etiqueta, fontWeight: 700, border: "none", cursor: "pointer",
        background: vista === v ? (T.isDark ? "#E6EDF3" : "#0F172A") : "transparent", color: vista === v ? (T.isDark ? "#0D1117" : "#fff") : T.textMuted }}>{txt}</button>
  );
  return (
    <Panel T={T} titulo="Rutas de la API" icono={<ListTree size={15} />} cuerpo={{ padding: 0 }}
      acciones={<div role="tablist" aria-label="Orden de las rutas" style={{ display: "flex", border: `1px solid ${T.border}`, borderRadius: 6, overflow: "hidden" }}>{pestana("uso", "Más usadas")}{pestana("lentas", "Más lentas")}</div>}
      hayDatos={lista.length > 0} vacio="Aún no hay peticiones desde el arranque">
      <div className="mon-tabla-wrap">
        <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 440 }}>
          <thead><tr><th style={th}>Ruta</th><th style={{ ...th, textAlign: "right" }}>Llamadas</th><th style={{ ...th, textAlign: "right" }}>p95</th><th style={{ ...th, textAlign: "right" }}>Errores</th></tr></thead>
          <tbody>
            {lista.map(r => (
              <tr key={r.ruta}>
                <td className="mon-texto" style={{ ...celda, maxWidth: 260, color: T.text }} title={r.ruta}>{r.ruta}</td>
                <td style={{ ...celda, textAlign: "right" }}>{r.llamadas.toLocaleString("es-MX")}</td>
                <td style={{ ...celda, textAlign: "right", color: r.p95_ms > 500 ? AVISO : T.text, fontWeight: r.p95_ms > 500 ? 700 : 400 }}>
                  {r.p95_ms >= 1000 ? `${(r.p95_ms / 1000).toFixed(1)} s` : `${r.p95_ms} ms`}
                </td>
                <td style={{ ...celda, textAlign: "right", color: r.errores ? ERROR : T.textMuted }}>{r.errores}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

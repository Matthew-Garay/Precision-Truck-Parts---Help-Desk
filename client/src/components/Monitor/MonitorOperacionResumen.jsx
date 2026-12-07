/**
 * MonitorOperacionResumen.jsx — Operación del HelpDesk en una franja:
 * tickets abiertos, sin asignar, SLA vencido, solicitudes pendientes y
 * cumplimiento de 7 días, con acceso al tablero.
 *
 * @module client/components/Monitor/MonitorOperacionResumen
 */
import { Link } from "react-router-dom";
import { Ticket } from "lucide-react";
import { Panel } from "./MonitorPrimitivos.jsx";
import { ERROR, colorCumplimiento } from "./monitor-utils.js";
import { FS } from "../../utils/tipografia.js";

export default function MonitorOperacionResumen({ T, mon, pendientes, error }) {
  const r = mon?.resumen;
  const sla = mon?.sla;
  const cifras = [
    ["Tickets abiertos", r ? r.sin_asignar + r.en_progreso : "—", T.text],
    ["Sin asignar", r?.sin_asignar ?? "—", r?.sin_asignar ? T.orange : T.text],
    ["SLA vencido", r?.vencidos ?? "—", r?.vencidos ? ERROR : T.text],
    ["Solicitudes pendientes", pendientes ?? "—", T.text],
    ["Cumplimiento 7 días", sla?.porcentaje != null ? `${sla.porcentaje} %` : "—", colorCumplimiento(sla?.porcentaje)],
  ];
  return (
    <Panel T={T} titulo="Operación del HelpDesk" icono={<Ticket size={15} />} cuerpo={{ padding: 0 }} error={error}
      acciones={<Link to="/admin/dashboard" style={{ fontSize: FS.secundario, fontWeight: 700, color: "#fff", background: T.orange, padding: "4px 10px", borderRadius: 6, textDecoration: "none" }}>Abrir tablero</Link>}>
      <div className="mon-cifras mon-cifras-5">
        {cifras.map(([k, v, c]) => (
          <div key={k} style={{ padding: "9px 12px", borderRight: `1px solid ${T.border}`, borderBottom: `1px solid ${T.border}` }}>
            <span style={{ fontSize: FS.secundario, color: T.textMuted }}>{k}</span>
            <b style={{ display: "block", fontSize: FS.titulo, color: c, fontVariantNumeric: "tabular-nums" }}>{v}</b>
          </div>
        ))}
      </div>
    </Panel>
  );
}

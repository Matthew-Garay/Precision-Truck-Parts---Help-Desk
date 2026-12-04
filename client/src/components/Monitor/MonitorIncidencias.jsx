/**
 * MonitorIncidencias.jsx — Tabla de incidencias abiertas (tickets en proceso).
 *
 * Folio, título, solicitante, prioridad, técnico (o "Sin asignar"), tiempo
 * abierto y estado SLA (normal, por vencer o vencido). La fila recién creada
 * se resalta durante unos segundos.
 *
 * @module client/components/Monitor/MonitorIncidencias
 * @exports MonitorIncidencias (default)
 */
import { AlertOctagon } from "lucide-react";
import { Panel, Pastilla } from "./MonitorPrimitivos.jsx";
import { COLOR_SLA, duracion, estadoSlaMin, prioridadDe } from "./monitor-utils.js";
import { FS } from "../../utils/tipografia.js";

/** Fila de la tabla: una incidencia abierta. */
function FilaIncidencia({ T, t, resaltado }) {
  const sla = estadoSlaMin(t.minutos_abierto);
  const p = prioridadDe(t.prioridad);
  const celda = { padding: "9px 10px", fontSize: FS.secundario, whiteSpace: "nowrap" };
  return (
    <tr style={{ background: resaltado ? `${T.orange}1f` : "transparent", borderTop: `1px solid ${T.border}` }}>
      <td style={{ ...celda, borderLeft: `4px solid ${COLOR_SLA[sla]}`, fontFamily: "'JetBrains Mono','Courier New',monospace", fontWeight: 700, color: T.text }}>{t.folio_ticket}</td>
      <td style={{ ...celda, color: T.text, maxWidth: 260, overflow: "hidden", textOverflow: "ellipsis" }} title={t.titulo}>{t.titulo || "Sin título"}</td>
      <td style={{ ...celda, color: T.textMuted }}>{t.solicitante}</td>
      <td style={celda}><Pastilla color={p.color}>{t.prioridad}</Pastilla></td>
      <td style={{ ...celda, color: t.tecnico ? T.text : T.textFaint }}>{t.tecnico || "Sin asignar"}</td>
      <td style={{ ...celda, color: T.textMuted }}>{duracion(t.minutos_abierto * 60)}</td>
      <td style={celda}>{sla !== "normal" && <Pastilla color={COLOR_SLA[sla]}>{sla === "vencido" ? "SLA vencido" : "Por vencer"}</Pastilla>}</td>
    </tr>
  );
}

export default function MonitorIncidencias({ T, incidencias, error, resaltados, className }) {
  const lista = incidencias ?? [];
  return (
    <Panel
      T={T}
      titulo="Incidencias abiertas"
      icono={<AlertOctagon size={15} />}
      acento={T.orange}
      total={lista.length}
      error={error}
      hayDatos={lista.length > 0}
      vacio="No hay incidencias abiertas en este momento"
      className={className}
    >
      <div className="mon-tabla-wrap">
        <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 640 }}>
          <thead>
            <tr style={{ textAlign: "left", fontSize: FS.etiqueta, color: T.textMuted, textTransform: "uppercase", letterSpacing: "0.05em" }}>
              <th style={{ padding: "8px 10px" }}>Folio</th>
              <th style={{ padding: "8px 10px" }}>Título</th>
              <th style={{ padding: "8px 10px" }}>Solicitante</th>
              <th style={{ padding: "8px 10px" }}>Prioridad</th>
              <th style={{ padding: "8px 10px" }}>Técnico</th>
              <th style={{ padding: "8px 10px" }}>Abierto</th>
              <th style={{ padding: "8px 10px" }}>SLA</th>
            </tr>
          </thead>
          <tbody>
            {lista.map(t => (
              <FilaIncidencia key={t.id_ticket} T={T} t={t} resaltado={Boolean(resaltados[`t${t.id_ticket}`])} />
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

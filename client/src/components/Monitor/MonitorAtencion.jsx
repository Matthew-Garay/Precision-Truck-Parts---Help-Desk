/**
 * MonitorAtencion.jsx — "Requiere atención": las alertas que calcula el
 * servidor, la más grave primero, cada una explicada en una frase.
 *
 * @module client/components/Monitor/MonitorAtencion
 */
import { AlertTriangle, Bell, CheckCircle2, XCircle } from "lucide-react";
import { Panel } from "./MonitorPrimitivos.jsx";
import { AVISO, ERROR, OK } from "./monitor-utils.js";
import { FS } from "../../utils/tipografia.js";

export default function MonitorAtencion({ T, alertas }) {
  const lista = alertas ?? [];
  const hayCritica = lista.some(a => a.nivel === "critico");
  return (
    <Panel T={T} titulo="Requiere atención" icono={<Bell size={15} />} total={lista.length || null}
      acento={hayCritica ? ERROR : lista.length ? AVISO : OK} cuerpo={{ padding: 0 }}>
      {lista.length === 0 ? (
        <p style={{ margin: 0, padding: "12px", display: "flex", alignItems: "center", gap: 8, fontSize: FS.cuerpo, color: T.text }}>
          <CheckCircle2 size={16} color={OK} aria-hidden="true" /> Todo en orden.
        </p>
      ) : (
        <ul role="list" style={{ listStyle: "none", margin: 0, padding: 0 }}>
          {lista.map(a => {
            const critico = a.nivel === "critico";
            const Icono = critico ? XCircle : AlertTriangle;
            const color = critico ? ERROR : AVISO;
            return (
              <li key={a.clave} style={{ display: "flex", gap: 9, padding: "9px 12px", borderBottom: `1px solid ${T.border}` }}>
                <span aria-hidden="true" style={{ width: 24, height: 24, borderRadius: 6, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, background: `${color}1f`, color }}>
                  <Icono size={14} />
                </span>
                <div style={{ minWidth: 0 }}>
                  <b style={{ display: "block", fontSize: FS.cuerpo, color: T.text }}>
                    <span className="sr-only">{critico ? "Crítico: " : "Aviso: "}</span>{a.titulo}
                  </b>
                  <span style={{ fontSize: FS.secundario, color: T.textMuted, overflowWrap: "anywhere" }}>{a.detalle}</span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}

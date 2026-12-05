/**
 * MonitorConexiones.jsx — Conexiones del sistema con latencia real, e interfaces de red.
 *
 * Base de datos, Zoho, correo (SMTP), Socket.IO y almacenamiento. Cada fila
 * muestra el estado (operativo, con falla o desactivado) y la latencia en ms,
 * medidas en el servidor. Debajo, las interfaces de red activas del equipo.
 *
 * @module client/components/Monitor/MonitorConexiones
 * @exports MonitorConexiones (default)
 */
import { Plug } from "lucide-react";
import { Panel, Pastilla, Rotulo } from "./MonitorPrimitivos.jsx";
import { ERROR, NEUTRO, OK, colorLatencia } from "./monitor-utils.js";
import { FS } from "../../utils/tipografia.js";

/** Fila de un servicio: nombre, detalle, estado y latencia. */
function FilaServicio({ T, s }) {
  const color = s.estado === "ok" ? OK : s.estado === "desactivado" ? NEUTRO : ERROR;
  const texto = s.estado === "ok" ? "Operativo" : s.estado === "desactivado" ? "Desactivado" : "Con falla";
  return (
    <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) auto", gap: "4px 12px", alignItems: "center", padding: "10px 12px", borderRadius: 10, background: T.surfaceAlt, borderLeft: `4px solid ${color}` }}>
      <div style={{ minWidth: 0 }}>
        <p style={{ margin: 0, fontSize: "calc(14px + var(--fs-boost))", fontWeight: 700, color: T.text }}>{s.nombre}</p>
        <p style={{ margin: "2px 0 0", fontSize: "calc(12px + var(--fs-boost))", lineHeight: 1.35, overflowWrap: "anywhere", color: s.estado === "error" ? ERROR : T.textMuted }}>{s.detalle}</p>
      </div>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 4 }}>
        <Pastilla color={color}>{texto}</Pastilla>
        {s.estado !== "desactivado" && <span style={{ fontSize: "calc(12px + var(--fs-boost))", fontWeight: 800, color: colorLatencia(s.ms), fontVariantNumeric: "tabular-nums" }}>{s.ms} ms</span>}
      </div>
    </div>
  );
}

export default function MonitorConexiones({ T, sistema, className = "" }) {
  const servicios = sistema?.servicios ?? [];
  const red = sistema?.recursos?.red ?? [];
  const activos = servicios.filter(s => s.estado === "ok").length;
  return (
    <Panel
      T={T}
      titulo="Conexiones del sistema"
      icono={<Plug size={15} />}
      total={servicios.length ? `${activos}/${servicios.length}` : null}
      hayDatos={servicios.length > 0}
      vacio="Esperando la primera medición del servidor"
      className={className}
    >
      {servicios.map(s => <FilaServicio key={s.clave} T={T} s={s} />)}
      {red.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 6 }}>
          <Rotulo T={T}>Interfaces de red</Rotulo>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {red.map(i => (
              <span key={i.nombre} style={{ fontSize: FS.secundario, fontWeight: 600, color: T.text, background: T.surfaceAlt, border: `1px solid ${T.border}`, borderRadius: 8, padding: "4px 8px", maxWidth: "100%", overflowWrap: "anywhere" }}>
                {i.nombre}{i.ipv4 ? ` · ${i.ipv4}` : ""}
              </span>
            ))}
          </div>
        </div>
      )}
    </Panel>
  );
}

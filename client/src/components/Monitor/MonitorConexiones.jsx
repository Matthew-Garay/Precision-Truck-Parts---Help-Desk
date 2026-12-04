/**
 * MonitorConexiones.jsx — Panel de conexiones del sistema con latencia real.
 *
 * Base de datos, Zoho, correo (SMTP), Socket.IO y almacenamiento. Cada fila
 * muestra el estado (operativo, con falla o desactivado) y la latencia en ms,
 * medidas en el servidor.
 *
 * @module client/components/Monitor/MonitorConexiones
 * @exports MonitorConexiones (default)
 */
import { Plug } from "lucide-react";
import { Panel, Pastilla } from "./MonitorPrimitivos.jsx";
import { AZUL, ERROR, NEUTRO, OK, AVISO, colorLatencia } from "./monitor-utils.js";

/** Fila de un servicio: nombre, detalle, estado y latencia. */
function FilaServicio({ T, s }) {
  const color = s.estado === "ok" ? OK : s.estado === "desactivado" ? NEUTRO : ERROR;
  const texto = s.estado === "ok" ? "Operativo" : s.estado === "desactivado" ? "Desactivado" : "Con falla";
  return (
    <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) auto", gap: "4px 12px", alignItems: "center", padding: "10px 12px", borderRadius: 10, background: T.surfaceAlt, borderLeft: `4px solid ${color}` }}>
      <div style={{ minWidth: 0 }}>
        <p className="mon-texto" style={{ margin: 0, fontSize: "calc(14px + var(--fs-boost))", fontWeight: 700, color: T.text }} title={s.nombre}>{s.nombre}</p>
        <p style={{ margin: "2px 0 0", fontSize: "calc(12px + var(--fs-boost))", lineHeight: 1.35, overflowWrap: "anywhere", color: s.estado === "error" ? ERROR : T.textMuted }}>{s.detalle}</p>
      </div>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 4 }}>
        <Pastilla color={color}>{texto}</Pastilla>
        {s.estado !== "desactivado" && <span style={{ fontSize: "calc(12px + var(--fs-boost))", fontWeight: 800, color: colorLatencia(s.ms), fontVariantNumeric: "tabular-nums" }}>{s.ms} ms</span>}
      </div>
    </div>
  );
}

export default function MonitorConexiones({ T, sistema }) {
  const servicios = sistema?.servicios ?? [];
  const activos = servicios.filter(s => s.estado === "ok").length;
  const color = servicios.some(s => s.estado === "error") ? AVISO : AZUL;
  return (
    <Panel
      T={T}
      titulo="Conexiones del sistema"
      icono={<Plug size={15} />}
      acento={color}
      total={servicios.length ? `${activos}/${servicios.length}` : null}
      hayDatos={servicios.length > 0}
      vacio="Esperando la primera medición del servidor"
    >
      {servicios.map(s => <FilaServicio key={s.clave} T={T} s={s} />)}
    </Panel>
  );
}

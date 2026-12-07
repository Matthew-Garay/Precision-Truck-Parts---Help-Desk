/**
 * MonitorArchivos.jsx — Archivos del HelpDesk (lo que ocupa cada carpeta),
 * logs y último respaldo; el respaldo se marca en rojo si no está al día.
 *
 * @module client/components/Monitor/MonitorArchivos
 */
import { HardDrive } from "lucide-react";
import { Panel, Dato } from "./MonitorPrimitivos.jsx";
import { Dona } from "./Graficas.jsx";
import { AVISO, AZUL, ERROR, MORADO } from "./monitor-utils.js";

const NOMBRES = { Evidencias_Tickets: "Evidencias", Manuales: "Manuales", Insumos: "Insumos", Perfiles: "Fotos de perfil", Conocimiento: "Conocimiento" };
const formatoMb = (mb) => (mb >= 1024 ? `${(mb / 1024).toFixed(1)} GB` : `${mb} MB`);

export default function MonitorArchivos({ T, sistema }) {
  const carpetas = sistema?.archivos?.carpetas ?? [];
  const logs = sistema?.archivos?.logs;
  const st = sistema?.storage && !sistema.storage.error ? sistema.storage : null;
  const r = sistema?.respaldo && !sistema.respaldo.error ? sistema.respaldo : null;
  const colores = [T.orange, AZUL, MORADO, "#0f766e", "#94a3b8"];
  const partes = carpetas.filter(c => c.mb > 0).map((c, i) => ({ valor: c.mb, color: colores[i % colores.length], etiqueta: NOMBRES[c.carpeta] ?? c.carpeta }));
  const malo = r && r.estado !== "ok";
  return (
    <Panel T={T} titulo="Archivos y respaldos" icono={<HardDrive size={15} />} hayDatos={Boolean(sistema)} vacio="Esperando la primera medición" cuerpo={{ padding: "8px 12px", gap: 0 }}>
      {partes.length > 0 && <div style={{ padding: "4px 0 8px" }}><Dona T={T} partes={partes} etiqueta="Espacio por carpeta" formato={formatoMb} /></div>}
      {st && <Dato T={T} etiqueta="Archivos en total" valor={`${st.archivos.toLocaleString("es-MX")}${st.truncado ? "+" : ""} · ${formatoMb(st.peso_mb)}`} />}
      {logs && !logs.error && <Dato T={T} etiqueta="Logs del servidor" valor={`${logs.kb} KB · ${logs.archivos} archivos`} />}
      <div style={{ margin: "4px -12px 0", padding: "0 12px", background: malo ? `${ERROR}14` : "transparent" }}>
        <Dato T={T} etiqueta="Último respaldo"
          valor={<span style={{ color: malo ? ERROR : "inherit" }}>
            {!r ? "Sin dato" : r.estado === "sin_respaldo" ? "No hay respaldos" : `hace ${r.horas >= 48 ? `${Math.floor(r.horas / 24)} días` : `${r.horas} h`}${r.mb != null ? ` · ${formatoMb(r.mb)}` : ""}`}
          </span>} />
      </div>
      {r && r.estado !== "sin_respaldo" && (
        <Dato T={T} etiqueta="Destino" valor={<span style={{ color: r.mismo_disco ? AVISO : "inherit" }}>{r.mismo_disco ? "mismo disco que los datos" : "otro disco"}</span>} />
      )}
    </Panel>
  );
}

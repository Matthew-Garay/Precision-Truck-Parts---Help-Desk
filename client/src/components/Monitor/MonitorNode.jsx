/**
 * MonitorNode.jsx — Proceso Node del servidor: memoria con historial,
 * versión y entorno, arranque, retraso del event loop, correos del día y
 * clientes de tiempo real.
 *
 * @module client/components/Monitor/MonitorNode
 */
import { Hexagon } from "lucide-react";
import { Panel, Dato } from "./MonitorPrimitivos.jsx";
import { Chispa } from "./Graficas.jsx";
import { MORADO, ERROR, duracion } from "./monitor-utils.js";
import { FS } from "../../utils/tipografia.js";

export default function MonitorNode({ T, sistema, historial }) {
  const s = sistema?.servidor;
  const correo = sistema?.correo;
  const so = sistema?.sockets && !sistema.sockets.error ? sistema.sockets : null;
  return (
    <Panel T={T} titulo="Proceso Node" icono={<Hexagon size={15} />} hayDatos={Boolean(s)} vacio="Esperando la primera medición"
      cuerpo={{ padding: "8px 12px", gap: 0 }} acciones={s?.pid && <span style={{ fontSize: FS.secundario, color: T.textMuted }}>PID {s.pid}</span>}>
      {s && (
        <>
          <span style={{ fontSize: FS.secundario, color: T.textMuted }}>Memoria del proceso (RSS, MB)</span>
          <Chispa T={T} valores={(historial ?? []).map(m => m.rss_mb)} color={MORADO} alto={34} etiqueta="Memoria del proceso" unidad="MB" />
          <Dato T={T} etiqueta="Versión · entorno" valor={`${s.node} · ${s.entorno === "production" ? "producción" : s.entorno}`} />
          <Dato T={T} etiqueta="Activo desde" valor={`${duracion(s.uptime_s)}${s.arranque ? ` · ${new Date(s.arranque).toLocaleString("es-MX", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}` : ""}`} />
          <Dato T={T} etiqueta="Heap · RSS" valor={`${s.memoria.heap_usado_mb} · ${s.memoria.rss_mb} MB`} />
          <Dato T={T} etiqueta="Retraso del event loop" valor={s.loop_ms != null ? `${s.loop_ms} ms` : "—"} />
          {correo && !correo.error && (
            <Dato T={T} etiqueta="Correos hoy (enviados · fallidos)"
              valor={<>{correo.enviados_hoy} · <span style={{ color: correo.fallidos_hoy ? ERROR : "inherit" }}>{correo.fallidos_hoy}</span></>} />
          )}
          {so && <Dato T={T} etiqueta="Tiempo real (admins · usuarios)" valor={`${so.administradores} · ${so.usuarios}`} />}
        </>
      )}
    </Panel>
  );
}

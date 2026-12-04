/**
 * MonitorRecursos.jsx — Recursos del equipo, host y proceso Node.js.
 *
 * Barras de CPU, RAM, disco de storage/, disco del proyecto y heap de Node
 * con semáforo de uso; datos del host (sistema, CPU y MHz, zona horaria,
 * carga y URL en red); y las interfaces de red activas.
 *
 * @module client/components/Monitor/MonitorRecursos
 * @exports MonitorRecursos (default)
 */
import { Cpu } from "lucide-react";
import { Panel, Barra, Dato } from "./MonitorPrimitivos.jsx";
import { AZUL, colorUso, duracion } from "./monitor-utils.js";

export default function MonitorRecursos({ T, sistema }) {
  const recursos = sistema?.recursos;
  const host = sistema?.host;
  const servidor = sistema?.servidor;
  const error = recursos?.error;
  const heapPct = servidor?.memoria
    ? Math.round((servidor.memoria.heap_usado_mb / Math.max(1, servidor.memoria.heap_total_mb)) * 100)
    : null;

  return (
    <Panel
      T={T}
      titulo="Recursos del equipo"
      icono={<Cpu size={15} />}
      acento={AZUL}
      error={error}
      hayDatos={Boolean(recursos && !error)}
      vacio="Esperando la primera medición del equipo"
    >
      {recursos && !error && (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <Barra T={T} etiqueta={`CPU · ${recursos.cpus} núcleos${recursos.cpu_mhz ? ` · ${recursos.cpu_mhz} MHz` : ""}`}
            valor={recursos.cpu_pct ?? 0} max={100} color={colorUso(recursos.cpu_pct)} extra={recursos.cpu_pct == null ? " —" : "%"} />
          <Barra T={T} etiqueta={`RAM · ${recursos.ram.total_gb} GB`} valor={recursos.ram.usada_pct} max={100} color={colorUso(recursos.ram.usada_pct)} extra="%" />
          <Barra T={T} etiqueta={`Disco de storage · ${recursos.disco.libre_gb} GB libres de ${recursos.disco.total_gb}`}
            valor={recursos.disco.usado_pct ?? 0} max={100} color={colorUso(recursos.disco.usado_pct)} extra="%" />
          {recursos.disco_proyecto && (
            <Barra T={T} etiqueta={`Disco del proyecto · ${recursos.disco_proyecto.libre_gb} GB libres de ${recursos.disco_proyecto.total_gb}`}
              valor={recursos.disco_proyecto.usado_pct ?? 0} max={100} color={colorUso(recursos.disco_proyecto.usado_pct)} extra="%" />
          )}
          {heapPct != null && (
            <Barra T={T} etiqueta={`Heap de Node · ${servidor.memoria.heap_usado_mb} / ${servidor.memoria.heap_total_mb} MB`}
              valor={heapPct} max={100} color={colorUso(heapPct)} extra="%" />
          )}

          <div style={{ display: "flex", flexDirection: "column" }}>
            <Dato T={T} etiqueta="Sistema" valor={recursos.sistema} />
            <Dato T={T} etiqueta="Equipo encendido" valor={duracion(recursos.uptime_equipo_s)} />
            {servidor && <Dato T={T} etiqueta="Servidor activo" valor={duracion(servidor.uptime_s)} />}
            {servidor && <Dato T={T} etiqueta="Node · entorno" valor={`${servidor.node} · ${servidor.entorno}`} />}
            {servidor?.memoria && <Dato T={T} etiqueta="Proceso Node" valor={`RSS ${servidor.memoria.rss_mb} MB · externa ${servidor.memoria.externa_mb} MB`} />}
            {host && <Dato T={T} etiqueta="Host" valor={host.hostname} />}
            {host && <Dato T={T} etiqueta="CPU" valor={host.cpu_mhz ? `${host.cpu_modelo} · ${host.cpu_mhz} MHz` : host.cpu_modelo} />}
            {host && <Dato T={T} etiqueta="Zona horaria" valor={host.zona_horaria} />}
            {host && <Dato T={T} etiqueta="Carga promedio" valor={host.load_average ? host.load_average.join(" · ") : "No disponible en Windows"} />}
            {host && <Dato T={T} etiqueta="URL en red local" valor={host.url_red} />}
          </div>

          {recursos.red.length > 0 && (
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <span style={{ fontSize: 11, fontWeight: 800, color: T.textMuted, textTransform: "uppercase", letterSpacing: "0.08em" }}>Interfaces de red</span>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {recursos.red.map(i => (
                  <span key={i.nombre} style={{ fontSize: 12, fontWeight: 600, color: T.text, background: T.surfaceAlt, border: `1px solid ${T.border}`, borderRadius: 8, padding: "4px 8px", maxWidth: "100%", overflowWrap: "anywhere" }}>
                    {i.nombre}{i.ipv4 ? ` · ${i.ipv4}` : ""}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </Panel>
  );
}

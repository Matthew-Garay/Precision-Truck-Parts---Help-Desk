/**
 * MonitorRecursos.jsx — Recursos del equipo, almacenamiento, host y proceso Node.js.
 *
 * Barras de CPU, RAM, disco y heap de Node con semáforo de uso; filas de
 * almacenamiento (archivos y peso de storage/); datos del host (sistema, CPU
 * y MHz, zona horaria, carga y URL en red). Si el storage y el proyecto están
 * en el mismo disco, se muestra una sola barra de disco en vez de repetir la
 * misma cifra. Las interfaces de red están en Conexiones del sistema.
 *
 * @module client/components/Monitor/MonitorRecursos
 * @exports MonitorRecursos (default)
 */
import { Cpu } from "lucide-react";
import { Panel, Barra, Dato } from "./MonitorPrimitivos.jsx";
import { colorUso, duracion } from "./monitor-utils.js";

/** True si dos mediciones de disco describen la misma unidad (mismo total y libre). */
const mismoDisco = (a, b) => Boolean(a && b && a.total_gb === b.total_gb && a.libre_gb === b.libre_gb);

export default function MonitorRecursos({ T, sistema, className = "" }) {
  const recursos = sistema?.recursos;
  const host = sistema?.host;
  const servidor = sistema?.servidor;
  const storage = sistema?.storage;
  const error = recursos?.error;
  const heapPct = servidor?.memoria
    ? Math.round((servidor.memoria.heap_usado_mb / Math.max(1, servidor.memoria.heap_total_mb)) * 100)
    : null;
  const discoUnico = mismoDisco(recursos?.disco, recursos?.disco_proyecto);

  return (
    <Panel
      T={T}
      titulo="Recursos del equipo"
      icono={<Cpu size={15} />}
      error={error}
      hayDatos={Boolean(recursos && !error)}
      vacio="Esperando la primera medición del equipo"
      className={className}
    >
      {recursos && !error && (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <Barra T={T} etiqueta={`CPU · ${recursos.cpus} núcleos${recursos.cpu_mhz ? ` · ${recursos.cpu_mhz} MHz` : ""}`}
            valor={recursos.cpu_pct ?? 0} max={100} color={colorUso(recursos.cpu_pct)} extra={recursos.cpu_pct == null ? " —" : "%"} />
          {recursos.ram && <Barra T={T} etiqueta={`RAM · ${recursos.ram.total_gb} GB`} valor={recursos.ram.usada_pct} max={100} color={colorUso(recursos.ram.usada_pct)} extra="%" />}
          {recursos.disco && discoUnico && (
            <Barra T={T} etiqueta={`Disco del proyecto · ${recursos.disco.libre_gb} GB libres de ${recursos.disco.total_gb}`}
              valor={recursos.disco.usado_pct ?? 0} max={100} color={colorUso(recursos.disco.usado_pct)} extra="%" />
          )}
          {recursos.disco && !discoUnico && (
            <Barra T={T} etiqueta={`Disco de storage · ${recursos.disco.libre_gb} GB libres de ${recursos.disco.total_gb}`}
              valor={recursos.disco.usado_pct ?? 0} max={100} color={colorUso(recursos.disco.usado_pct)} extra="%" />
          )}
          {recursos.disco_proyecto && !discoUnico && (
            <Barra T={T} etiqueta={`Disco del proyecto · ${recursos.disco_proyecto.libre_gb} GB libres de ${recursos.disco_proyecto.total_gb}`}
              valor={recursos.disco_proyecto.usado_pct ?? 0} max={100} color={colorUso(recursos.disco_proyecto.usado_pct)} extra="%" />
          )}
          {heapPct != null && (
            <Barra T={T} etiqueta={`Heap de Node · ${servidor.memoria.heap_usado_mb} / ${servidor.memoria.heap_total_mb} MB`}
              valor={heapPct} max={100} color={colorUso(heapPct)} extra="%" />
          )}

          <div style={{ display: "flex", flexDirection: "column" }}>
            {storage && !storage.error && <Dato T={T} etiqueta="Archivos en storage/" valor={`${storage.archivos.toLocaleString("es-MX")}${storage.truncado ? "+" : ""} · ${storage.peso_mb} MB`} />}
            {storage && !storage.error && <Dato T={T} etiqueta="Escritura en storage/" valor={storage.escribible ? "Permitida" : "Sin permiso"} />}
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
        </div>
      )}
    </Panel>
  );
}

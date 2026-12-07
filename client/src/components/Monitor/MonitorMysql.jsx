/**
 * MonitorMysql.jsx — MySQL a fondo: consultas por segundo con historial,
 * conexiones, latencia, consultas lentas, tamaño y tablas más pesadas.
 *
 * @module client/components/Monitor/MonitorMysql
 */
import { Database } from "lucide-react";
import { Panel, Dato, Medidor } from "./MonitorPrimitivos.jsx";
import { Chispa } from "./Graficas.jsx";
import { AZUL, duracion } from "./monitor-utils.js";
import { FS } from "../../utils/tipografia.js";

export default function MonitorMysql({ T, sistema, historial }) {
  const my = sistema?.mysql;
  const ok = my && !my.error;
  const lat = (sistema?.servicios ?? []).find(s => s.clave === "base_datos")?.ms;
  const maxTabla = ok ? Math.max(1, ...my.top_tablas.map(t => t.mb)) : 1;
  return (
    <Panel T={T} titulo={ok ? `MySQL ${my.version.split("-")[0]}` : "MySQL"} icono={<Database size={15} />} error={my?.error}
      hayDatos={Boolean(ok)} vacio="Esperando la primera medición" cuerpo={{ padding: "8px 12px", gap: 0 }}
      acciones={ok && my.uptime_s != null && <span style={{ fontSize: FS.secundario, color: T.textMuted }}>encendido {duracion(my.uptime_s)}</span>}>
      {ok && (
        <>
          <span style={{ fontSize: FS.secundario, color: T.textMuted }}>Consultas por segundo</span>
          <Chispa T={T} valores={(historial ?? []).map(m => m.consultas_s)} color={AZUL} alto={34} etiqueta="Consultas por segundo" />
          <Dato T={T} etiqueta="Conexiones (pool · base · máx.)" valor={`${my.activas ?? 0}/${my.limite ?? "?"} · ${my.hilos ?? "—"} · ${my.max_conexiones}`} />
          <Dato T={T} etiqueta="Latencia de consulta" valor={lat != null ? `${lat} ms` : "—"} />
          <Dato T={T} etiqueta="Consultas lentas (desde que arrancó)" valor={my.consultas_lentas ?? "—"} />
          <Dato T={T} etiqueta="Tamaño · tablas" valor={`${my.tamano_mb} MB · ${my.tablas}`} />
          <span style={{ marginTop: 8, fontSize: FS.secundario, fontWeight: 700, color: T.textMuted }}>Tablas más pesadas</span>
          {my.top_tablas.map(t => (
            <div key={t.nombre} style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) 70px 56px", gap: 8, alignItems: "center", padding: "3px 0" }}>
              <span className="mon-texto" style={{ fontSize: FS.cuerpo, color: T.text }} title={t.nombre}>{t.nombre}</span>
              <Medidor T={T} pct={(t.mb / maxTabla) * 100} color={AZUL} />
              <span style={{ fontSize: FS.cuerpo, fontWeight: 700, textAlign: "right", fontVariantNumeric: "tabular-nums", color: T.text }}>{t.mb} MB</span>
            </div>
          ))}
        </>
      )}
    </Panel>
  );
}

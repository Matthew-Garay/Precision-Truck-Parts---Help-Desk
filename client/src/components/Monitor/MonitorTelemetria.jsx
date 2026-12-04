/**
 * MonitorTelemetria.jsx — Telemetría de base de datos, tiempo real, tráfico,
 * correo y almacenamiento en un solo bloque.
 *
 * Cada subsección usa su propia medición del servidor y muestra su error si
 * falla, sin ocultar las demás.
 *
 * @module client/components/Monitor/MonitorTelemetria
 * @exports MonitorTelemetria (default)
 */
import { Database } from "lucide-react";
import { Panel, Barra, Dato } from "./MonitorPrimitivos.jsx";
import { MORADO, ERROR, colorUso } from "./monitor-utils.js";

/** Encabezado pequeño de subsección con su error opcional. */
function Subseccion({ T, titulo, error, children }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
      <span style={{ fontSize: 11, fontWeight: 800, color: T.textMuted, textTransform: "uppercase", letterSpacing: "0.08em" }}>{titulo}</span>
      {error
        ? <p style={{ margin: 0, fontSize: 12, color: ERROR }}>No disponible: {error}</p>
        : children}
    </div>
  );
}

export default function MonitorTelemetria({ T, sistema }) {
  const db = sistema?.db;
  const sockets = sistema?.sockets;
  const http = sistema?.http;
  const correo = sistema?.correo;
  const storage = sistema?.storage;
  const hayDatos = Boolean(db || sockets || http || correo || storage);
  const poolPct = db && !db.error && db.limite
    ? Math.round(((db.activas ?? 0) / db.limite) * 100)
    : null;

  return (
    <Panel
      T={T}
      titulo="Base de datos y tráfico"
      icono={<Database size={15} />}
      acento={MORADO}
      hayDatos={hayDatos}
      vacio="Esperando la primera medición del servidor"
    >
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <Subseccion T={T} titulo="MySQL" error={db?.error}>
          {db && !db.error && (
            <>
              <Barra T={T} etiqueta={`Conexiones del pool · ${db.activas ?? 0} de ${db.limite ?? "?"}`}
                valor={db.activas ?? 0} max={db.limite || 1} color={colorUso(poolPct)} />
              <Dato T={T} etiqueta="Tamaño de la base" valor={`${db.tamano_mb} MB`} />
              <Dato T={T} etiqueta="Tablas" valor={db.tablas} />
            </>
          )}
        </Subseccion>

        <Subseccion T={T} titulo="Tiempo real (Socket.IO)" error={sockets?.error}>
          {sockets && !sockets.error && (
            <>
              <Dato T={T} etiqueta="Clientes conectados" valor={sockets.clientes} />
              <Dato T={T} etiqueta="Administradores / usuarios" valor={`${sockets.administradores} / ${sockets.usuarios}`} />
              <Dato T={T} etiqueta="Salas activas" valor={sockets.salas_activas} />
            </>
          )}
        </Subseccion>

        <Subseccion T={T} titulo="Tráfico HTTP desde el arranque" error={http?.error}>
          {http && !http.error && (
            <>
              <Dato T={T} etiqueta="Peticiones" valor={http.total} />
              <Dato T={T} etiqueta="Errores 4xx / 5xx" valor={`${http.errores_4xx} / ${http.errores_5xx}`} />
              <Dato T={T} etiqueta="Tiempo promedio" valor={http.tiempo_promedio_ms != null ? `${http.tiempo_promedio_ms} ms` : "Sin peticiones aún"} />
              <Dato T={T} etiqueta="Última respuesta" valor={http.ultima_respuesta_ms != null ? `${http.ultima_respuesta_ms} ms` : "Sin peticiones aún"} />
            </>
          )}
        </Subseccion>

        <Subseccion T={T} titulo="Correo de hoy" error={correo?.error}>
          {correo && !correo.error && (
            <>
              <Dato T={T} etiqueta="Enviados" valor={correo.enviados_hoy} />
              <Dato T={T} etiqueta="Fallidos" valor={correo.fallidos_hoy} />
            </>
          )}
        </Subseccion>

        <Subseccion T={T} titulo="Almacenamiento (storage)" error={storage?.error}>
          {storage && !storage.error && (
            <>
              <Dato T={T} etiqueta="Archivos" valor={`${storage.archivos.toLocaleString("es-MX")}${storage.truncado ? "+" : ""}`} />
              <Dato T={T} etiqueta="Peso" valor={`${storage.peso_mb} MB`} />
              <Dato T={T} etiqueta="Escritura" valor={storage.escribible ? "Permitida" : "Sin permiso"} />
            </>
          )}
        </Subseccion>
      </div>
    </Panel>
  );
}

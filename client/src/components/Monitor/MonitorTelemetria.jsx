/**
 * MonitorTelemetria.jsx — Telemetría de base de datos, tiempo real y tráfico
 * (con correo) en un solo panel de ancho completo.
 *
 * Cada subsección usa su propia medición del servidor y muestra su error si
 * falla, sin ocultar las demás. Son tres bloques que se acomodan en una fila
 * (`.mon-tele`: 3 columnas desde 1100 px, apilados en pantallas menores).
 * El almacenamiento está en Recursos del equipo, porque es uso de disco.
 *
 * @module client/components/Monitor/MonitorTelemetria
 * @exports MonitorTelemetria (default)
 */
import { Database } from "lucide-react";
import { Panel, Barra, Dato, Rotulo } from "./MonitorPrimitivos.jsx";
import { ERROR, colorUso } from "./monitor-utils.js";
import { FS } from "../../utils/tipografia.js";

/** Bloque de una subsección: rótulo, su error opcional o su contenido. */
function Subseccion({ T, titulo, error, children }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 4, minWidth: 0 }}>
      <Rotulo T={T}>{titulo}</Rotulo>
      {error
        ? <p style={{ margin: 0, fontSize: FS.secundario, color: ERROR }}>No disponible: {error}</p>
        : children}
    </div>
  );
}

export default function MonitorTelemetria({ T, sistema, className = "" }) {
  const db = sistema?.db;
  const sockets = sistema?.sockets;
  const http = sistema?.http;
  const correo = sistema?.correo;
  const hayDatos = Boolean(db || sockets || http || correo);
  const poolPct = db && !db.error && db.limite
    ? Math.round(((db.activas ?? 0) / db.limite) * 100)
    : null;

  return (
    <Panel
      T={T}
      titulo="Base de datos y tráfico"
      icono={<Database size={15} />}
      hayDatos={hayDatos}
      vacio="Esperando la primera medición del servidor"
      className={className}
    >
      <div className="mon-tele">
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

        <Subseccion T={T} titulo="Tráfico y correo">
          {http && !http.error && (
            <>
              <Dato T={T} etiqueta="Peticiones desde el arranque" valor={http.total} />
              <Dato T={T} etiqueta="Errores 4xx / 5xx" valor={`${http.errores_4xx} / ${http.errores_5xx}`} />
              <Dato T={T} etiqueta="Tiempo promedio" valor={http.tiempo_promedio_ms != null ? `${http.tiempo_promedio_ms} ms` : "Sin peticiones aún"} />
              <Dato T={T} etiqueta="Última respuesta" valor={http.ultima_respuesta_ms != null ? `${http.ultima_respuesta_ms} ms` : "Sin peticiones aún"} />
            </>
          )}
          {http?.error && <p style={{ margin: 0, fontSize: FS.secundario, color: ERROR }}>No disponible: {http.error}</p>}
          {correo && !correo.error && (
            <>
              <Dato T={T} etiqueta="Correos enviados hoy" valor={correo.enviados_hoy} />
              <Dato T={T} etiqueta="Correos fallidos hoy" valor={correo.fallidos_hoy} />
            </>
          )}
          {correo?.error && <p style={{ margin: 0, fontSize: FS.secundario, color: ERROR }}>Correo no disponible: {correo.error}</p>}
        </Subseccion>
      </div>
    </Panel>
  );
}

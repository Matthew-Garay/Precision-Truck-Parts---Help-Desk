/**
 * MonitorOperacion.jsx — Fila de operación del help desk.
 *
 * Incidencias abiertas (ancho principal), carga por técnico, solicitudes de
 * insumos con aviso de stock en cero (enlace al inventario), abiertas por
 * prioridad, personas conectadas y distribución por sucursal y departamento.
 * Las tarjetas vacías muestran un estado compacto con el motivo; la cuadrícula
 * se acomoda por breakpoint en la hoja de estilos del monitor (clases mon-op-*).
 *
 * @module client/components/Monitor/MonitorOperacion
 * @exports MonitorOperacion (default)
 */
import { Link } from "react-router-dom";
import { Users, Package, Gauge, UserRound, Building2, Layers } from "lucide-react";
import { Panel, Barra, Pastilla, EstadoVacio } from "./MonitorPrimitivos.jsx";
import MonitorIncidencias from "./MonitorIncidencias.jsx";
import { AZUL, ERROR, OK, AVISO, hace, prioridadDe } from "./monitor-utils.js";
import { FS } from "../../utils/tipografia.js";

/** Carga relativa por técnico: tickets en proceso y resueltos hoy. */
function CargaTecnicos({ T, carga, error }) {
  const lista = carga ?? [];
  const max = Math.max(1, ...lista.map(c => c.activos));
  return (
    <Panel T={T} titulo="Carga por técnico" icono={<Users size={15} />} acento={AZUL} total={lista.length}
      error={error} hayDatos={lista.length > 0} className="mon-op-medio"
      vacio="Sin tickets asignados a técnicos">
      {lista.map(c => (
        <Barra key={c.id_tecnico} T={T} etiqueta={`${c.nombre} · ${c.resueltos_hoy} resueltos hoy`}
          valor={c.activos} max={max} color={c.porcentaje_carga >= 80 ? ERROR : AZUL} extra={` · ${c.porcentaje_carga}%`} />
      ))}
    </Panel>
  );
}

/** Una solicitud de insumos: folio, prioridad, solicitante, detalle y antigüedad. */
function FilaSolicitud({ T, s, ahora, resaltado }) {
  const p = prioridadDe(s.prioridad);
  const detalle = [s.total_insumos ? `${s.total_insumos} insumo${s.total_insumos !== 1 ? "s" : ""}` : "", s.insumos_nombres, s.nombre_sucursal]
    .filter(Boolean).join(" · ");
  return (
    <div style={{
      display: "grid", gridTemplateColumns: "auto minmax(0,1fr) auto", gap: 12, alignItems: "center",
      padding: "10px 12px", borderRadius: 10,
      background: resaltado ? `${T.orange}1f` : T.surfaceAlt,
      border: `1px solid ${resaltado ? T.orange : T.border}`,
      borderLeft: `5px solid ${p.color}`,
    }}>
      <div style={{ display: "flex", flexDirection: "column", gap: 5, alignItems: "flex-start" }}>
        <span style={{ fontFamily: "'JetBrains Mono','Courier New',monospace", fontWeight: 700, fontSize: FS.enfasis, color: T.text }}>{s.folio_solicitud}</span>
        <Pastilla color={p.color}>{s.prioridad || "Media"}</Pastilla>
      </div>
      <div style={{ minWidth: 0 }}>
        <p className="mon-texto" style={{ margin: 0, fontWeight: 700, fontSize: FS.cuerpo, color: T.text }} title={s.nombre_empleado}>{s.nombre_empleado || "Solicitud"}</p>
        <p className="mon-texto" style={{ margin: "2px 0 0", fontSize: FS.secundario, color: T.textMuted }} title={detalle}>{detalle}</p>
      </div>
      <span style={{ fontSize: FS.secundario, color: T.textFaint, whiteSpace: "nowrap" }}>{hace(s.fecha, ahora)}</span>
    </div>
  );
}

/** Solicitudes pendientes con el aviso de insumos sin stock y enlace al inventario. */
function PanelSolicitudes({ T, solicitudes, insumos, error, resaltados, ahora }) {
  const lista = solicitudes ?? [];
  const sinStock = insumos?.sin_stock ?? 0;
  const activos = insumos?.activos ?? 0;
  return (
    <Panel T={T} titulo="Solicitudes de insumos" icono={<Package size={15} />} acento={AVISO} total={lista.length}
      error={error} className="mon-op-medio">
      {insumos && (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap", padding: "8px 12px", borderRadius: 10, background: sinStock > 0 ? `${ERROR}12` : T.surfaceAlt, border: `1px solid ${sinStock > 0 ? `${ERROR}55` : T.border}` }}>
          <span style={{ fontSize: FS.secundario, color: T.text }}>
            <strong style={{ color: sinStock > 0 ? ERROR : OK }}>{sinStock} de {activos}</strong> insumos activos sin stock
          </span>
          {sinStock > 0 && <Link to="/admin/inventario" style={{ fontSize: FS.secundario, fontWeight: 700, color: T.orange, textDecoration: "none" }}>Ver inventario →</Link>}
        </div>
      )}
      {lista.length > 0
        ? lista.map(s => (
            <FilaSolicitud key={s.id_solicitud} T={T} s={s} ahora={ahora} resaltado={Boolean(resaltados[`s${s.id_solicitud}`])} />
          ))
        : <EstadoVacio T={T} texto="Sin solicitudes pendientes" />}
    </Panel>
  );
}

/** Personas con sesión abierta en las últimas 12 horas. */
function PanelConectados({ T, conectados, ahora }) {
  const lista = conectados ?? [];
  return (
    <Panel T={T} titulo="Conectados ahora" icono={<UserRound size={15} />} acento={OK} total={lista.length}
      hayDatos={lista.length > 0} className="mon-op-medio"
      vacio="Nadie con sesión abierta en las últimas 12 h">
      {lista.map((c, i) => (
        <div key={`${c.nombre}-${i}`} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, padding: "8px 10px", borderRadius: 10, background: T.surfaceAlt }}>
          <div style={{ minWidth: 0 }}>
            <p className="mon-texto" style={{ margin: 0, fontSize: FS.cuerpo, fontWeight: 700, color: T.text }} title={c.nombre}>{c.nombre}</p>
            <p style={{ margin: "2px 0 0", fontSize: FS.secundario, color: T.textMuted }}>{c.rol}</p>
          </div>
          <span style={{ fontSize: FS.secundario, color: T.textFaint, whiteSpace: "nowrap" }}>{hace(c.desde, ahora)}</span>
        </div>
      ))}
    </Panel>
  );
}

/** Abiertas por prioridad: Urgente, Alta, Media y Baja. */
function PanelPrioridad({ T, prioridades, error }) {
  const valores = prioridades ?? {};
  const total = Object.values(valores).reduce((a, v) => a + v, 0);
  const max = Math.max(1, ...Object.values(valores));
  return (
    <Panel T={T} titulo="Abiertas por prioridad" icono={<Gauge size={15} />} acento={ERROR} total={total}
      error={error} hayDatos={total > 0} className="mon-op-medio"
      vacio="Sin tickets abiertos">
      {["Urgente", "Alta", "Media", "Baja"].map(k => (
        <Barra key={k} T={T} etiqueta={k} valor={valores[k] ?? 0} max={max} color={prioridadDe(k).color} />
      ))}
    </Panel>
  );
}

/** Distribución de tickets abiertos por sucursal o departamento. */
function PanelDistribucion({ T, titulo, icono, lista, color, vacio, error, className }) {
  const datos = lista ?? [];
  const max = Math.max(1, ...datos.map(c => c.total));
  return (
    <Panel T={T} titulo={titulo} icono={icono} acento={color} total={datos.length} error={error}
      hayDatos={datos.length > 0} className={className} vacio={vacio}>
      {datos.map(c => <Barra key={c.nombre} T={T} etiqueta={c.nombre} valor={c.total} max={max} color={color} />)}
    </Panel>
  );
}

/**
 * Fila completa de operación. Todas las tarjetas comparten la cuadrícula
 * `.mon-op`, así que no quedan huecos grandes en ninguna resolución.
 */
export default function MonitorOperacion({ T, mon, sistema, solicitudes, errores, resaltados, ahora, opError }) {
  const op = sistema?.operacion;
  const errorOp = opError ? `operación: ${opError}` : null;
  return (
    <div className="mon-op">
      <MonitorIncidencias T={T} incidencias={op?.incidencias_abiertas} error={errorOp} resaltados={resaltados} className="mon-op-ancho" />
      <CargaTecnicos T={T} carga={op?.carga_tecnicos} error={errorOp} />
      <PanelSolicitudes T={T} solicitudes={solicitudes} insumos={op?.insumos} error={errores.solicitudes && `solicitudes: ${errores.solicitudes}`} resaltados={resaltados} ahora={ahora} />
      <PanelConectados T={T} conectados={sistema?.conectados} ahora={ahora} />
      <PanelPrioridad T={T} prioridades={mon?.prioridades} error={errores.tickets && `tickets: ${errores.tickets}`} />
      <PanelDistribucion T={T} titulo="Por sucursal" icono={<Building2 size={15} />} lista={op?.por_sucursal} color={T.orange}
        vacio="Sin incidencias abiertas por sucursal" error={errorOp} className="mon-op-tercio" />
      <PanelDistribucion T={T} titulo="Por departamento" icono={<Layers size={15} />} lista={op?.por_departamento} color={AZUL}
        vacio="Sin incidencias abiertas por departamento" error={errorOp} className="mon-op-tercio" />
    </div>
  );
}

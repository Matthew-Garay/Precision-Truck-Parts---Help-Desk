/**
 * MonitorKpis.jsx — Fila de ocho indicadores clave de operación.
 *
 * Tickets sin asignar, en progreso, por vencer y vencidos según el SLA de 48 h,
 * nuevos y cerrados del día, cumplimiento de 7 días con MTTR, y solicitudes de
 * insumos pendientes. Un valor no disponible se muestra como "—".
 *
 * @module client/components/Monitor/MonitorKpis
 * @exports MonitorKpis (default)
 */
import { Indicador } from "./MonitorPrimitivos.jsx";
import { AVISO, AVISO_MIN, AZUL, ERROR, MORADO, OK, SLA_MIN, colorCumplimiento } from "./monitor-utils.js";

export default function MonitorKpis({ T, mon, op }) {
  const r = mon?.resumen;
  const sla = mon?.sla;
  const sol = op?.solicitudes;
  const sinStock = op?.insumos?.sin_stock;

  return (
    <div className="mon-kpis">
      <Indicador T={T} titulo="Sin asignar" valor={r?.sin_asignar ?? "—"}
        color={r?.sin_asignar > 0 ? T.orange : T.text} alerta={r?.sin_asignar > 0}
        sub="Esperando técnico" />
      <Indicador T={T} titulo="En progreso" valor={r?.en_progreso ?? "—"}
        color={AZUL} sub="Con técnico asignado" />
      <Indicador T={T} titulo="Por vencer SLA" valor={r?.por_vencer ?? "—"}
        color={r?.por_vencer > 0 ? AVISO : OK} alerta={r?.por_vencer > 0}
        sub={`Entre ${AVISO_MIN / 60} h y ${SLA_MIN / 60} h`} />
      <Indicador T={T} titulo="SLA vencido" valor={r?.vencidos ?? "—"}
        color={r?.vencidos > 0 ? ERROR : OK} alerta={r?.vencidos > 0}
        sub="Más de 48 h abiertos" />
      <Indicador T={T} titulo="Nuevos hoy" valor={r?.nuevos_hoy ?? "—"}
        color={MORADO} sub="Tickets creados hoy" />
      <Indicador T={T} titulo="Cerrados hoy" valor={r?.cerrados_hoy ?? "—"}
        color={AZUL} sub="Resueltos o no resueltos" />
      <Indicador T={T} titulo="Cumplimiento 7 d"
        valor={sla?.porcentaje != null ? `${sla.porcentaje}%` : "—"}
        color={colorCumplimiento(sla?.porcentaje)}
        sub={sla ? `${sla.dentro} de ${sla.cerrados} · MTTR ${mon?.mttr_horas != null ? `${mon.mttr_horas} h` : "—"}` : "Sin cierres en 7 días"} />
      <Indicador T={T} titulo="Solicitudes de insumos" valor={sol?.pendientes ?? "—"}
        color={sol?.criticas > 0 ? ERROR : AZUL} alerta={sol?.criticas > 0}
        sub={sol ? `${sol.criticas} críticas · ${sinStock ?? 0} productos sin stock` : "Pendientes de entrega"} />
    </div>
  );
}

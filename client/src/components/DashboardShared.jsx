/**
 * DashboardShared.jsx
 *
 * Componentes graficos y de layout compartidos entre el dashboard
 * del administrador y el del usuario.
 *
 * Componentes exportados:
 *
 * GraficaPastel({ data, size, T })
 *   Grafica de pastel SVG con strokeDasharray. Muestra el total en el centro.
 *   data = [{ label, color, valor }]
 *
 * SeccionMetricas({ T, metricas })
 *   Tres tarjetas para el dashboard del administrador:
 *   tiempo promedio de resolucion, tickets por departamento con barras,
 *   y tendencia mensual de los ultimos 6 meses con grafica de barras interactiva.
 *
 * SeccionMetricasUsuario({ T, tickets })
 *   Fila de KPIs para el dashboard del usuario: total, en proceso,
 *   resueltos, sin resolver, tasa de resolucion y tiempo promedio.
 *
 * SeccionEstadisticas({ T, tickets, solicitudes, metricasSolicitudes? })
 *   Dos tarjetas: reportes por prioridad (con barras) y reportes por
 *   estatus (con grafica de pastel y barras). Combina tickets y solicitudes.
 *
 * KanbanBoard({ T, tickets, solicitudes, onVerTicket, onVerSolicitud, inline })
 *   Tablero kanban de cuatro columnas (Urgente, Alta, Media, Baja).
 *   Muestra tickets en proceso y solicitudes activas mezclados.
 *   Cada card es clicable y llama a onVerTicket u onVerSolicitud.
 *   Con inline=true se renderiza en un grid en lugar de scroll horizontal.
 *
 * PanelDerecho({ T, nombre, departamento, sucursal, tickets })
 *   Panel lateral fijo visible en pantallas lg o mayores.
 *   Contiene indicador de estado activo, reloj, estadisticas
 *   personales con barra de tasa de resolucion y calendario mensual.
 *
 * @module client/components/DashboardShared
 * @requires react
 * @requires lucide-react
 * @requires ./RelojCalendario.jsx
 * @requires ./Card.jsx
 * @requires ../services/api-client.js
 * @requires ../utils/tipografia.js
 * @exports GraficaPastel
 * @exports SeccionMetricas
 * @exports SeccionMetricasUsuario
 * @exports SeccionEstadisticas
 * @exports SeccionInsumos
 * @exports KanbanBoard
 * @exports PanelDerecho
 */
import { useState, useEffect, useRef } from "react";
import FotoPerfil from "./FotoPerfil.jsx";
import { User, Clock, CheckCircle2, Timer, Building2, BarChart2, Package, TrendingUp, Boxes, Layers, TrendingDown, AlertTriangle } from "lucide-react";
import { RelojFecha, Calendario } from './RelojCalendario.jsx';
import { useCardStyles } from './Card.jsx';
import { apiFetch, API_ROUTES } from '../services/api-client.js';

import { FS } from '../utils/tipografia.js';
import { diaMes } from '../utils/fechas.js';
// -- TENDENCIA CHART (HTML puro, sin SVG, 100% responsive) ----
function TendenciaChart({ tendencia, T, isDark, MESES_CORTOS }) {
  const maxVal     = Math.max(...tendencia.map(t => t.total), 1);
  const totalAcum  = tendencia.reduce((s, t) => s + t.total, 0);
  const totalRes   = tendencia.reduce((s, t) => s + t.resueltos, 0);
  const tasaGlobal = totalAcum > 0 ? Math.round((totalRes / totalAcum) * 100) : 0;

  // Mes activo (hover)
  const [hover, setHover] = useState(null);
  const mesActivo = hover !== null ? tendencia[hover] : tendencia[tendencia.length - 1];
  const idxActivo = hover !== null ? hover : tendencia.length - 1;

  return (
    <div style={{ width: "100%" }}>

      {/* Tooltip del mes seleccionado */}
      {mesActivo && (
        <div style={{
          marginBottom: "6px", padding: "6px 8px", borderRadius: "8px",
          background: isDark ? "rgba(255,255,255,0.05)" : T.surfaceAlt,
          border: `1px solid ${isDark ? "rgba(255,255,255,0.08)" : T.border}`,
          display: "flex", alignItems: "center", justifyContent: "space-between",
        }}>
          <span style={{ fontSize: FS.etiqueta, fontWeight: 800, color: T.orange }}>
            {(() => { const [, m] = mesActivo.mes.split("-"); return MESES_CORTOS[parseInt(m) - 1]; })()}
          </span>
          <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
            <span style={{ fontSize: FS.etiqueta, fontWeight: 700, color: isDark ? "rgba(255,255,255,0.6)" : T.text }}>
              Total: <b style={{ color: T.orange }}>{mesActivo.total}</b>
            </span>
            <span style={{ fontSize: FS.etiqueta, fontWeight: 700, color: "#16a34a" }}>
              Res: {mesActivo.resueltos}
            </span>
            <span style={{ fontSize: FS.etiqueta, fontWeight: 700,
              color: mesActivo.total > 0
                ? (Math.round((mesActivo.resueltos / mesActivo.total) * 100) >= 75 ? "#16a34a"
                  : Math.round((mesActivo.resueltos / mesActivo.total) * 100) >= 50 ? "#ca8a04" : "#dc2626")
                : "#94a3b8"
            }}>
              {mesActivo.total > 0 ? Math.round((mesActivo.resueltos / mesActivo.total) * 100) : 0}%
            </span>
          </div>
        </div>
      )}

      {/* Zona de barras: con un solo mes no hay tendencia que mostrar (sería un bloque
          enorme); basta el resumen de números de abajo. */}
      {tendencia.length > 1 && (<>
      <div style={{ display: "flex", alignItems: "flex-end", gap: "3px", height: "48px", width: "100%" }}>
        {tendencia.map((t, i) => {
          const esActivo = i === idxActivo;
          const pctT = t.total     > 0 ? Math.max((t.total     / maxVal) * 100, 5) : 0;
          const pctR = t.resueltos > 0 ? Math.max((t.resueltos / maxVal) * 100, 3) : 0;
          const colorT = esActivo ? T.orange : (isDark ? "rgba(244,121,32,0.45)" : "rgba(244,121,32,0.35)");
          const colorR = esActivo ? "#16a34a" : (isDark ? "rgba(22,163,74,0.5)" : "rgba(22,163,74,0.4)");
          return (
            <div key={i}
              style={{ flex: 1, minWidth: 0, display: "flex", alignItems: "flex-end", gap: "2px", height: "100%", cursor: "pointer" }}
              onMouseEnter={() => setHover(i)}
              onMouseLeave={() => setHover(null)}>
              <div style={{ flex: 1, height: `${pctT}%`, minHeight: t.total > 0 ? "4px" : "0", background: colorT, borderRadius: "3px 3px 1px 1px", transition: "height 0.3s, background 0.2s" }} />
              <div style={{ flex: 1, height: `${pctR}%`, minHeight: t.resueltos > 0 ? "3px" : "0", background: colorR, borderRadius: "3px 3px 1px 1px", transition: "height 0.3s, background 0.2s" }} />
            </div>
          );
        })}
      </div>

      {/* Fila de etiquetas de mes */}
      <div style={{ display: "flex", gap: "4px", marginTop: "4px" }}>
        {tendencia.map((t, i) => {
          const [, mesNum] = t.mes.split("-");
          const label    = MESES_CORTOS[parseInt(mesNum) - 1];
          const esActivo = i === idxActivo;
          return (
            <div key={i} style={{ flex: 1, display: "flex", justifyContent: "center" }}>
              <span style={{ fontSize: FS.etiqueta, fontWeight: esActivo ? 800 : 500, lineHeight: 1,
                color: esActivo ? T.orange : (isDark ? "rgba(255,255,255,0.28)" : "#94a3b8") }}>
                {label}
              </span>
            </div>
          );
        })}
      </div>
      </>)}

      {/* Panel de datos globales */}
      <div style={{
        marginTop: "6px", borderRadius: "6px", overflow: "hidden",
        border: `1px solid ${isDark ? "rgba(255,255,255,0.08)" : T.border}`,
      }}>
        <div style={{
          display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(90px, 1fr))",
          background: isDark ? "rgba(255,255,255,0.03)" : T.surfaceAlt,
        }}>
          {[
            { label: "Total",     val: totalAcum,       color: T.orange },
            { label: "Resueltos", val: totalRes,         color: "#16a34a" },
            { label: "Tasa",      val: `${tasaGlobal}%`, color: tasaGlobal >= 75 ? "#16a34a" : tasaGlobal >= 50 ? "#ca8a04" : "#dc2626" },
          ].map(({ label, val, color }, i) => (
            <div key={i} style={{
              padding: "4px 6px",
              borderRight: i < 2 ? `1px solid ${isDark ? "rgba(255,255,255,0.07)" : T.border}` : "none",
              display: "flex", flexDirection: "column", alignItems: "center", gap: "2px",
            }}>
              <span style={{ fontSize: FS.enfasis, fontWeight: 900, color, lineHeight: 1, fontVariantNumeric: "tabular-nums" }}>{val}</span>
              <span style={{ fontSize: FS.etiqueta, fontWeight: 600, color: isDark ? "rgba(255,255,255,0.3)" : "#94a3b8", textTransform: "uppercase", letterSpacing: "0.06em" }}>{label}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Leyenda */}
      <div style={{ display: "flex", alignItems: "center", gap: "8px", marginTop: "5px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "4px" }}>
          <span style={{ width: "8px", height: "8px", borderRadius: "2px", background: T.orange, flexShrink: 0 }} />
          <span style={{ fontSize: FS.etiqueta, fontWeight: 600, color: isDark ? "rgba(255,255,255,0.35)" : "#94a3b8" }}>Total</span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: "4px" }}>
          <span style={{ width: "8px", height: "8px", borderRadius: "2px", background: "#16a34a", flexShrink: 0 }} />
          <span style={{ fontSize: FS.etiqueta, fontWeight: 600, color: isDark ? "rgba(255,255,255,0.35)" : "#94a3b8" }}>Resueltos</span>
        </div>
        <span style={{ marginLeft: "auto", fontSize: FS.etiqueta, fontWeight: 700, padding: "2px 7px", borderRadius: "99px",
          background: isDark ? "rgba(255,255,255,0.06)" : "#f1f5f9",
          color: isDark ? "rgba(255,255,255,0.3)" : "#94a3b8" }}>
          {tendencia.length}m
        </span>
      </div>
    </div>
  );
}

// -- GRAFICA PASTEL --
export function GraficaPastel({ data, size = 80, T }) {
  const total  = data.reduce((s, d) => s + d.valor, 0);
  const isDark = T?.isDark;
  const r = size / 2 - 8, cx = size / 2, cy = size / 2;
  const circ = 2 * Math.PI * r;

  if (total === 0) return (
    <svg width={size} height={size}>
      <circle cx={cx} cy={cy} r={r} fill="none"
        stroke={isDark ? "rgba(255,255,255,0.1)" : "#e2e8f0"} strokeWidth="10" />
      <text x={cx} y={cy + 4} textAnchor="middle" fontSize="9"
        fill={isDark ? "rgba(255,255,255,0.3)" : "#94a3b8"} fontWeight="600">Sin datos</text>
    </svg>
  );

  let offset = 0;
  const segs = data.map(d => {
    const dash = (d.valor / total) * circ;
    const s = { ...d, dash, gap: circ - dash, offset };
    offset += dash;
    return s;
  });

  return (
    <div style={{ position: "relative", width: size, height: size }}>
      <svg width={size} height={size} style={{ transform: "rotate(-90deg)" }}>
        {segs.map((s, i) => (
          <circle key={i} cx={cx} cy={cy} r={r} fill="none"
            stroke={s.color} strokeWidth="10"
            strokeDasharray={`${s.dash} ${s.gap}`}
            strokeDashoffset={-s.offset} strokeLinecap="butt" />
        ))}
      </svg>
      <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column",
        alignItems: "center", justifyContent: "center", pointerEvents: "none" }}>
        <span style={{ fontSize: FS.subtitulo, fontWeight: 900, lineHeight: 1,
          color: isDark ? "#f1f5f9" : "#1D1D1B" }}>{total}</span>
        <span style={{ fontSize: FS.etiqueta, fontWeight: 600, marginTop: "2px",
          color: isDark ? "rgba(255,255,255,0.4)" : "#94a3b8" }}>total</span>
      </div>
    </div>
  );
}

// -- SECCION METRICAS AVANZADAS --
export function SeccionMetricas({ T, metricas }) {
  const isDark = T.isDark;
  // Los hooks van antes de cualquier return: si no, al pasar metricas de
  // null a cargadas cambia el número de hooks y React truena el componente.
  const { card: cardStyle, hdr } = useCardStyles(T, "elevated");
  if (!metricas) return null;

  const { promedio_horas = 0, porDepartamento = [], tendencia = [] } = metricas;

  // Tiempo promedio formateado
  const horas = parseFloat(promedio_horas) || 0;
  const tiempoLabel = horas === 0 ? "-" : horas < 1 ? `${Math.round(horas * 60)} min` : horas < 24 ? `${horas.toFixed(1)} h` : `${(horas / 24).toFixed(1)} dias`;

  // Tendencia: etiquetas de mes abreviadas
  const MESES_CORTOS = ["Ene","Feb","Mar","Abr","May","Jun","Jul","Ago","Sep","Oct","Nov","Dic"];

  // Departamentos: maximo 5
  const deptos = porDepartamento.slice(0, 5);
  const maxDepto = Math.max(...deptos.map(d => d.total), 1);

  return (
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5 mb-2 w-full">

      {/* Tiempo promedio de resolucion */}
      <div className="rounded-xl overflow-hidden" style={cardStyle}>
        <div className="px-3 py-1.5 flex items-center gap-2" style={hdr}>
          <div className="w-1 h-3 rounded-full" style={{ background: "#3b82f6" }} />
          <Timer size={10} style={{ color: isDark ? "rgba(255,255,255,0.4)" : T.textMuted }} />
          <p className="text-[calc(9px+var(--fs-boost))] font-black uppercase tracking-widest"
            style={{ color: isDark ? "rgba(255,255,255,0.45)" : T.textMuted }}>Tiempo prom. de resolución</p>
        </div>
        <div className="px-2.5 py-1.5 flex flex-col items-center justify-center gap-0.5">
          <span className="text-[calc(18px+var(--fs-boost))] sm:text-[calc(18px+var(--fs-boost))] font-black" style={{ color: "#3b82f6" }}>{tiempoLabel}</span>
          <span className="text-[calc(9px+var(--fs-boost))] font-semibold" style={{ color: T.textMuted }}>promedio por ticket resuelto</span>
          <div className="mt-1 flex items-center gap-1.5 px-2 py-0.5 rounded-full"
            style={{ background: isDark ? "rgba(59,130,246,0.12)" : "#eff6ff", border: "1px solid rgba(59,130,246,0.2)" }}>
            <Clock size={9} style={{ color: "#3b82f6" }} />
            <span className="text-[calc(9px+var(--fs-boost))] font-bold" style={{ color: "#3b82f6" }} title="Tiempo máximo esperado para atender un ticket">Meta: 2 días</span>
          </div>
        </div>
      </div>

      {/* Tickets por departamento */}
      <div className="rounded-xl overflow-hidden" style={cardStyle}>
        <div className="px-3 py-1.5 flex items-center gap-2" style={hdr}>
          <div className="w-1 h-3 rounded-full" style={{ background: "#F47920" }} />
          <Building2 size={10} style={{ color: isDark ? "rgba(255,255,255,0.4)" : T.textMuted }} />
          <p className="text-[calc(9px+var(--fs-boost))] font-black uppercase tracking-widest"
            style={{ color: isDark ? "rgba(255,255,255,0.45)" : T.textMuted }}>Tickets por área</p>
        </div>
        <div className="px-2.5 py-1.5 flex flex-col gap-1">
          {deptos.length === 0 ? (
            <p className="text-[calc(11px+var(--fs-boost))] text-center py-3" style={{ color: T.textFaint }}>Sin datos</p>
          ) : deptos.map((d, i) => {
            const pct = Math.round((d.total / maxDepto) * 100);
            const resPct = d.total > 0 ? Math.round((d.resueltos / d.total) * 100) : 0;
            return (
              <div key={i} className="flex flex-col gap-1">
                <div className="flex items-center justify-between">
                  <span className="text-[calc(10px+var(--fs-boost))] font-semibold truncate max-w-[65%]"
                    style={{ color: isDark ? "rgba(255,255,255,0.65)" : T.text }}>
                    {d.departamento || "Sin puesto"}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[calc(10px+var(--fs-boost))] font-black" style={{ color: T.orange }}>{d.total}</span>
                    <span className="text-[calc(9px+var(--fs-boost))]" style={{ color: "#16a34a" }}>({resPct}% res.)</span>
                  </div>
                </div>
                <div className="h-1.5 rounded-full overflow-hidden"
                  style={{ background: isDark ? "rgba(255,255,255,0.06)" : T.border }}>
                  <div className="h-full rounded-full transition-all duration-700"
                    style={{ width: `${Math.max(pct, 4)}%`, background: `linear-gradient(90deg, #F47920, #ffb347)` }} />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Tendencia mensual */}
      <div className="rounded-xl overflow-hidden" style={cardStyle}>
        <div className="px-3 py-1.5 flex items-center justify-between" style={hdr}>
          <div className="flex items-center gap-2">
            <div className="w-1 h-3 rounded-full" style={{ background: "#16a34a" }} />
            <BarChart2 size={10} style={{ color: isDark ? "rgba(255,255,255,0.4)" : T.textMuted }} />
            <p className="text-[calc(9px+var(--fs-boost))] font-black uppercase tracking-widest"
              style={{ color: isDark ? "rgba(255,255,255,0.45)" : T.textMuted }}>Tendencia Mensual</p>
          </div>
          {tendencia.length >= 2 && (() => {
            const diff = tendencia[tendencia.length-1].total - tendencia[tendencia.length-2].total;
            const sube = diff > 0;
            return (
              <span className="flex items-center gap-1 text-[calc(9px+var(--fs-boost))] font-bold px-2 py-0.5 rounded-full"
                style={{
                  background: sube ? (isDark ? "rgba(220,38,38,0.12)" : "#fef2f2") : (isDark ? "rgba(22,163,74,0.12)" : "#f0fdf4"),
                  color: sube ? "#dc2626" : "#16a34a",
                }}>
                {sube ? "▲" : "▼"} {Math.abs(diff)} vs ant.
              </span>
            );
          })()}
        </div>
        <div className="px-2 pt-1.5 pb-1">
          {tendencia.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-6 gap-2">
              <BarChart2 size={20} style={{ color: T.textFaint }} />
              <p className="text-[calc(10px+var(--fs-boost))]" style={{ color: T.textFaint }}>Sin datos</p>
            </div>
          ) : (
            <TendenciaChart tendencia={tendencia} T={T} isDark={isDark} MESES_CORTOS={MESES_CORTOS} />
          )}
        </div>
      </div>

    </div>
  );
}

// -- SECCION ESTADISTICAS --
export function SeccionMetricasUsuario({ T, tickets = [] }) {
  const isDark = T.isDark;
  const total     = tickets.length;
  const resueltos = tickets.filter(t => t.estatus === "Resuelto").length;
  const enProceso = tickets.filter(t => t.estatus === "En proceso").length;
  const noRes     = tickets.filter(t => t.estatus === "No Resuelto").length;

  const conTiempo = tickets.filter(t => t.estatus === "Resuelto" && t.fecha_subido && t.fecha_resuelto);
  const promedioH = conTiempo.length > 0
    ? conTiempo.reduce((s, t) => s + (new Date(t.fecha_resuelto) - new Date(t.fecha_subido)) / 36e5, 0) / conTiempo.length
    : 0;
  const fmtTiempo = promedioH === 0 ? "-" : promedioH < 1 ? `${Math.round(promedioH * 60)} min` : promedioH < 24 ? `${promedioH.toFixed(1)} h` : `${(promedioH / 24).toFixed(1)} dias`;

  const tasaRes = total > 0 ? Math.round((resueltos / total) * 100) : 0;

  const { card: cardStyle } = useCardStyles(T, "elevated");

  const stats = [
    { label: "Mis tickets",   val: total,     color: "#3b82f6", bgL: "#eff6ff", bgD: "#0f1f3d" },
    { label: "En proceso",    val: enProceso, color: "#F47920", bgL: "#fff7ed", bgD: "#2d1200" },
    { label: "Resueltos",     val: resueltos, color: "#16a34a", bgL: "#f0fdf4", bgD: "#071a0e" },
    { label: "Sin resolver",  val: noRes,     color: "#dc2626", bgL: "#fef2f2", bgD: "#2d0a0a" },
  ];

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-1.5 sm:gap-2 mb-2 w-full">
      {stats.map((s, i) => (
        <div key={i} className="rounded-xl px-2.5 py-2 flex flex-col gap-0.5"
          style={{ background: isDark ? s.bgD : s.bgL, border: `1px solid ${isDark ? "rgba(255,255,255,0.07)" : T.border}` }}>
          <p className="text-[calc(9px+var(--fs-boost))] font-bold uppercase tracking-wider" style={{ color: isDark ? "rgba(255,255,255,0.4)" : T.textMuted }}>{s.label}</p>
          <p className="text-[calc(16px+var(--fs-boost))] sm:text-[calc(18px+var(--fs-boost))] font-black leading-none" style={{ color: s.color }}>{s.val}</p>
        </div>
      ))}

      <div className="rounded-xl px-2.5 py-2 flex flex-col gap-0.5 col-span-1" style={cardStyle}>
        <p className="text-[calc(9px+var(--fs-boost))] font-bold uppercase tracking-wider" style={{ color: T.textMuted }}>Tasa resolucion</p>
        <p className="text-[calc(16px+var(--fs-boost))] sm:text-[calc(18px+var(--fs-boost))] font-black leading-none" style={{ color: "#16a34a" }}>{tasaRes}%</p>
        <div className="h-1 rounded-full overflow-hidden mt-1" style={{ background: isDark ? "rgba(255,255,255,0.08)" : T.border }}>
          <div className="h-full rounded-full transition-all duration-700"
            style={{ width: `${tasaRes}%`, background: "linear-gradient(90deg,#16a34a,#4ade80)" }} />
        </div>
      </div>

      <div className="rounded-xl px-2.5 py-2 flex flex-col gap-0.5 col-span-1" style={cardStyle}>
        <p className="text-[calc(9px+var(--fs-boost))] font-bold uppercase tracking-wider" style={{ color: T.textMuted }}>Tiempo prom.</p>
        <p className="text-[calc(13px+var(--fs-boost))] sm:text-[calc(16px+var(--fs-boost))] font-black leading-none" style={{ color: "#3b82f6" }}>{fmtTiempo}</p>
        <p className="text-[calc(9px+var(--fs-boost))]" style={{ color: T.textFaint }}>por ticket resuelto</p>
      </div>
    </div>
  );
}

export function SeccionEstadisticas({ T, tickets = [], solicitudes = [], metricasSolicitudes = null }) {
  const isDark = T.isDark;

  // "Soporte Técnico" y "Auxiliar de Soporte Técnico" no cuentan en las
  // estadísticas: ese equipo ATIENDE las incidencias, no las solicita.
  // Solo se reflejan las demás áreas. (Mismo criterio que Ticket.getMetricas
  // e HistorialIncidencias.) Se filtra por NOMBRE para ser robusto.
  const DEPTOS_SOPORTE = ["Soporte Técnico", "Auxiliar de Soporte Técnico"];
  const noSoporte = x => !DEPTOS_SOPORTE.includes(x.nombre_departamento);
  const tk  = tickets.filter(noSoporte);
  const sol = solicitudes.filter(noSoporte);

  const total = tk.length;

  const prioridadData = [
    { label: "Urgente", color: "#dc2626", bg: "#fee2e2" },
    { label: "Alta",    color: "#ea580c", bg: "#ffedd5" },
    { label: "Media",   color: "#ca8a04", bg: "#fef9c3" },
    { label: "Baja",    color: "#16a34a", bg: "#dcfce7" },
  ].map(p => ({
    ...p,
    valor:   tk.filter(t => t.prioridad === p.label).length,
    // Con métricas del servidor (admin) se cuentan TODAS las solicitudes y las
    // salidas internas activas; la lista `solicitudes` del admin trae solo las
    // pendientes, y contarla dejaba fuera lo aceptado, lo negado y las salidas.
    insumos: metricasSolicitudes
      ? Number(metricasSolicitudes[`p_${p.label.toLowerCase()}`]) || 0
      : sol.filter(s => s.prioridad === p.label).length,
  }));
  const totalSol = prioridadData.reduce((n, p) => n + p.insumos, 0);

  const estatusData = [
    { label: "Resuelto",    color: "#16a34a", valor: tk.filter(t => t.estatus === "Resuelto").length },
    { label: "En proceso",  color: "#ca8a04", valor: tk.filter(t => t.estatus === "En proceso").length },
    { label: "No Resuelto", color: "#ea580c", valor: tk.filter(t => t.estatus === "No Resuelto").length },
  ];
  const totalEstatus = estatusData.reduce((s, d) => s + d.valor, 0);

  const { card: cardStyle, hdr } = useCardStyles(T, "elevated");

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 mb-2 w-full">
      <div className="rounded-xl overflow-hidden" style={cardStyle}>
        <div className="px-3 py-1.5 flex items-center gap-2" style={hdr}>
          <div className="w-1 h-3 rounded-full" style={{ background: "#F47920" }} />
          <p className="text-[calc(9px+var(--fs-boost))] font-black uppercase tracking-widest"
            style={{ color: isDark ? "rgba(255,255,255,0.45)" : T.textMuted }}>Reportes por Prioridad</p>
          {/* Leyenda: el número es de tickets; el globo azul, de solicitudes de insumo */}
          {totalSol > 0 && (
            <span className="ml-auto flex items-center gap-1 text-[calc(9px+var(--fs-boost))] font-semibold" style={{ color: T.textFaint }}>
              tickets · <Package size={9} style={{ color: '#3b82f6' }} /> solicitudes
            </span>
          )}
        </div>
        <div className="px-2.5 py-1.5 flex flex-col gap-1">
          {prioridadData.map((p, i) => {
            const totalFila = p.valor + p.insumos;
            const granTotal = total + totalSol;
            const pct = granTotal > 0 ? Math.round((totalFila / granTotal) * 100) : 0;
            return (
              <div key={i} className="flex flex-col gap-1">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full" style={{ background: p.color }} />
                    <span className="text-[calc(10px+var(--fs-boost))] font-semibold"
                      style={{ color: isDark ? "rgba(255,255,255,0.65)" : T.text }}>{p.label}</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[calc(10px+var(--fs-boost))] font-black" style={{ color: p.color }} title={`${p.valor} ticket${p.valor !== 1 ? 's' : ''}`}>{p.valor}</span>
                    {p.insumos > 0 && (
                      <span className="flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[calc(9px+var(--fs-boost))] font-black"
                        title={`${p.insumos} solicitud${p.insumos !== 1 ? 'es' : ''} de insumo`}
                        style={{ background: isDark ? 'rgba(59,130,246,0.2)' : '#dbeafe', color: '#3b82f6', border: '1px solid rgba(59,130,246,0.3)' }}>
                        <Package size={8} />{p.insumos}
                      </span>
                    )}
                  </div>
                </div>
                <div className="relative h-3 rounded-full overflow-hidden"
                  style={{ background: isDark ? "rgba(255,255,255,0.06)" : p.bg }}>
                  {/* Sin registros no se pinta la barra (antes el relleno dejaba una mancha de color) */}
                  {totalFila > 0 && (
                    <div className="h-full rounded-full flex items-center justify-end pr-2 transition-all duration-700"
                      style={{ width: `${Math.max(pct, 10)}%`, background: p.color }}>
                      <span className="text-[calc(9px+var(--fs-boost))] font-black text-white">{pct}%</span>
                    </div>
                  )}
                  {totalFila === 0 && (
                    <span className="absolute inset-0 flex items-center pl-2.5 text-[calc(9px+var(--fs-boost))]"
                      style={{ color: isDark ? "rgba(255,255,255,0.2)" : T.textFaint }}>Sin registros</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="rounded-xl overflow-hidden flex flex-col" style={cardStyle}>
        <div className="px-3 py-1.5 flex items-center gap-2" style={hdr}>
          <div className="w-1 h-3 rounded-full" style={{ background: "#F47920" }} />
          <p className="text-[calc(9px+var(--fs-boost))] font-black uppercase tracking-widest"
            style={{ color: isDark ? "rgba(255,255,255,0.45)" : T.textMuted }}>Reportes por Estatus</p>
        </div>
        <div className="px-2.5 py-1.5 flex gap-2.5 flex-1">
          <div className="flex-shrink-0"><GraficaPastel data={estatusData} size={54} T={T} /></div>
          <div className="flex flex-col gap-1.5 flex-1 justify-center">
            {estatusData.map((e, i) => {
              const pct = totalEstatus > 0 ? Math.round((e.valor / totalEstatus) * 100) : 0;
              return (
                <div key={i} className="flex flex-col gap-1">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: e.color }} />
                      <span className="text-[calc(10px+var(--fs-boost))] font-semibold"
                        style={{ color: isDark ? "rgba(255,255,255,0.65)" : T.text }}>{e.label}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-[calc(10px+var(--fs-boost))] font-black" style={{ color: e.color }}>{e.valor}</span>
                      <span className="text-[calc(9px+var(--fs-boost))] font-semibold" style={{ color: T.textFaint }}>({pct}%)</span>
                    </div>
                  </div>
                  <div className="h-1.5 rounded-full overflow-hidden"
                    style={{ background: isDark ? "rgba(255,255,255,0.06)" : T.border }}>
                    <div className="h-full rounded-full transition-all duration-700"
                      style={{ width: `${pct > 0 ? Math.max(pct, 5) : 0}%`, background: e.color }} />
                  </div>
                </div>
              );
            })}
            <div className="mt-1 pt-1 border-t" style={{ borderColor: isDark ? "rgba(255,255,255,0.07)" : T.border }}>
              <div className="flex items-center justify-between mb-1">
                <span className="text-[calc(9px+var(--fs-boost))] font-black uppercase tracking-widest" style={{ color: T.textFaint }}>
                  Tasa de resolucion
                </span>
                <span className="text-[calc(9px+var(--fs-boost))] font-black" style={{ color: "#16a34a" }}>
                  {totalEstatus > 0 ? Math.round((estatusData[0].valor / totalEstatus) * 100) : 0}%
                </span>
              </div>
              <div className="h-1.5 rounded-full overflow-hidden"
                style={{ background: isDark ? "rgba(255,255,255,0.06)" : T.border }}>
                <div className="h-full rounded-full transition-all duration-700"
                  style={{
                    width: `${totalEstatus > 0 ? Math.round((estatusData[0].valor / totalEstatus) * 100) : 0}%`,
                    background: "linear-gradient(90deg, #16a34a, #4ade80)",
                  }} />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// -- SECCION INSUMOS (inventario) ----------------------------------------
export function SeccionInsumos({ T }) {
  const isDark = T.isDark;
  const { card: cardStyle } = useCardStyles(T, "elevated");
  const [insumos, setInsumos] = useState([]);
  const [movimientos, setMovimientos] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let vivo = true;
    Promise.all([
      apiFetch(API_ROUTES.INVENTARIO).then(r => r.json()).catch(() => []),
      apiFetch(`${API_ROUTES.MOVIMIENTOS_INSUMOS}?limit=500`).then(r => r.json()).catch(() => ({ rows: [] })),
    ]).then(([inv, movs]) => {
      if (!vivo) return;
      setInsumos(Array.isArray(inv) ? inv : []);
      setMovimientos(Array.isArray(movs?.rows) ? movs.rows : []);
    }).finally(() => { if (vivo) setLoading(false); });
    return () => { vivo = false; };
  }, []);

  if (loading) {
    return (
      <div className="mb-2 w-full">
        <div className="rounded-xl px-4 py-4 flex items-center justify-center" style={cardStyle}>
          <span className="text-[calc(11px+var(--fs-boost))] font-semibold" style={{ color: T.textMuted }}>Cargando inventario...</span>
        </div>
      </div>
    );
  }

  const num = v => Number(v) || 0;
  const total       = insumos.length;
  const disponibles = insumos.filter(i => i.disponibilidad === "Disponible").length;
  const stockBajo   = insumos.filter(i => i.disponibilidad === "Stock bajo").length;
  const sinStock    = insumos.filter(i => i.disponibilidad === "Sin stock").length;
  const unidades    = insumos.reduce((s, i) => s + num(i.stock), 0);

  const disponibilidadData = [
    { label: "Disponible", color: "#16a34a", valor: disponibles },
    { label: "Stock bajo", color: "#ca8a04", valor: stockBajo },
    { label: "Sin stock",  color: "#dc2626", valor: sinStock },
  ];
  const totalDisp = disponibilidadData.reduce((s, d) => s + d.valor, 0);

  const movData = [
    { label: "Entradas", color: "#16a34a", valor: movimientos.filter(m => m.tipo === "Entrada").length },
    { label: "Salidas",  color: "#dc2626", valor: movimientos.filter(m => m.tipo === "Salida").length },
    { label: "Ajustes",  color: "#3b82f6", valor: movimientos.filter(m => m.tipo === "Ajuste").length },
  ];
  const maxMov = Math.max(...movData.map(d => d.valor), 1);

  const kpis = [
    { label: "Total",      valor: total,      color: "#F47920", Icon: Boxes },
    { label: "Unidades",   valor: unidades,   color: "#3b82f6", Icon: Layers },
    { label: "Stock bajo", valor: stockBajo,  color: "#ca8a04", Icon: TrendingDown },
    { label: "Sin stock",  valor: sinStock,   color: "#dc2626", Icon: AlertTriangle },
  ];
  return (
    <div className="mb-2 w-full max-w-5xl mx-auto">
      {/* KPIs compactos */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 mb-2.5">
        {kpis.map(({ label, valor, color, Icon }) => (
          <div key={label} className="rounded-xl px-4 py-3 flex items-center gap-3" style={cardStyle}>
            <div className="w-10 h-10 rounded-lg flex items-center justify-center flex-shrink-0"
              style={{ background: isDark ? `${color}22` : `${color}18` }}>
              <Icon size={20} style={{ color }} />
            </div>
            <div className="min-w-0">
              <p className="text-[calc(10px+var(--fs-boost))] font-black uppercase tracking-wider truncate" style={{ color: T.textFaint }}>{label}</p>
              <p className="text-[calc(18px+var(--fs-boost))] font-black leading-none mt-1" style={{ color }}>{valor}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Dos graficas compactas en una fila */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {/* Disponibilidad */}
        <div className="rounded-xl overflow-hidden flex items-center gap-4 px-4 py-3.5" style={cardStyle}>
          <div className="flex-shrink-0"><GraficaPastel data={disponibilidadData} size={78} T={T} /></div>
          <div className="flex flex-col gap-2 flex-1 min-w-0">
            <p className="text-[calc(10px+var(--fs-boost))] font-black uppercase tracking-widest" style={{ color: T.textFaint }}>Disponibilidad</p>
            {disponibilidadData.map((d, i) => {
              const pct = totalDisp > 0 ? Math.round((d.valor / totalDisp) * 100) : 0;
              return (
                <div key={i} className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: d.color }} />
                    <span className="text-[calc(12px+var(--fs-boost))] font-semibold truncate" style={{ color: isDark ? "rgba(255,255,255,0.65)" : T.text }}>{d.label}</span>
                  </div>
                  <div className="flex items-center gap-1.5 flex-shrink-0">
                    <span className="text-[calc(12px+var(--fs-boost))] font-black" style={{ color: d.color }}>{d.valor}</span>
                    <span className="text-[calc(10px+var(--fs-boost))] font-semibold" style={{ color: T.textFaint }}>({pct}%)</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Movimientos */}
        <div className="rounded-xl overflow-hidden flex flex-col justify-center gap-2 px-4 py-3.5" style={cardStyle}>
          <p className="text-[calc(10px+var(--fs-boost))] font-black uppercase tracking-widest" style={{ color: T.textFaint }}>Movimientos</p>
          {movData.map((d, i) => {
            const pct = Math.round((d.valor / maxMov) * 100);
            return (
              <div key={i} className="flex flex-col gap-1">
                <div className="flex items-center justify-between">
                  <span className="text-[calc(12px+var(--fs-boost))] font-semibold" style={{ color: isDark ? "rgba(255,255,255,0.65)" : T.text }}>{d.label}</span>
                  <span className="text-[calc(12px+var(--fs-boost))] font-black" style={{ color: d.color }}>{d.valor}</span>
                </div>
                <div className="h-1.5 rounded-full overflow-hidden" style={{ background: isDark ? "rgba(255,255,255,0.06)" : T.border }}>
                  <div className="h-full rounded-full transition-all duration-700"
                    style={{ width: `${d.valor > 0 ? Math.max(pct, 8) : 0}%`, background: d.color }} />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// -- KANBAN BOARD --
const PRIORIDADES = [
  { id: "Urgente", label: "Urgente", color: "#dc2626", bg: "#fee2e2", bgDark: "rgba(220,38,38,0.18)" },
  { id: "Alta",    label: "Alta",    color: "#ea580c", bg: "#ffedd5", bgDark: "rgba(234,88,12,0.18)"  },
  { id: "Media",   label: "Media",   color: "#ca8a04", bg: "#fef9c3", bgDark: "rgba(202,138,4,0.18)"  },
  { id: "Baja",    label: "Baja",    color: "#16a34a", bg: "#dcfce7", bgDark: "rgba(22,163,74,0.18)"  },
];

// Estatus de solicitudes de insumo que ya no están activas (no aparecen en el tablero).
const ESTATUS_CERRADOS_KANBAN = new Set(['Resuelto', 'No Resuelto', 'Rechazado', 'Cancelado', 'Cerrado', 'cerrado', 'Aceptado', 'aceptado']);
const DURACION_NUEVO_MS = 10000;   // cuánto dura la animación y la etiqueta "Nuevo"
const MAX_LLEGADAS_ANIMADAS = 5;   // una recarga con más elementos no se anima (no son llegadas)
const claveKanban = (i) => (i._tipo === 'insumo' ? `sol-${i.id_solicitud}` : `tk-${i.id_ticket}`);

/** Animaciones de llegada del tablero (se inyectan con el componente). */
const ESTILOS_KANBAN = `
  @keyframes kanban-llegada { from { opacity: 0; transform: translateY(-10px) scale(.97); } to { opacity: 1; transform: none; } }
  @keyframes kanban-pulso { 0% { box-shadow: 0 0 0 0 rgba(244,121,32,.55); } 100% { box-shadow: 0 0 0 12px rgba(244,121,32,0); } }
  @keyframes kanban-contador { 0%, 100% { transform: scale(1); } 50% { transform: scale(1.3); } }
  .kanban-nuevo { animation: kanban-llegada .45s ease-out both, kanban-pulso 1.2s ease-out 4; border-color: #F47920 !important; }
  .kanban-contador { animation: kanban-contador .6s ease-in-out 3; }
  .kanban-badge-nuevo { background: #F47920; color: #fff; font-size: calc(8px + var(--fs-boost)); font-weight: 800; letter-spacing: .06em; padding: 1px 6px; border-radius: 999px; text-transform: uppercase; }
  @media (prefers-reduced-motion: reduce) { .kanban-nuevo, .kanban-contador { animation: none; } }
`;

function BadgeNuevo() {
  return <span className="kanban-badge-nuevo">Nuevo</span>;
}

/** Props para que una tarjeta clicable se pueda enfocar con Tab y abrir con Enter o Espacio. */
function tarjetaClicable(onAbrir, etiqueta) {
  if (!onAbrir) return {};
  return {
    role: "button",
    tabIndex: 0,
    "aria-label": etiqueta,
    onClick: onAbrir,
    onKeyDown: (e) => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onAbrir(); }
    },
  };
}

export function KanbanBoard({ T, tickets = [], solicitudes = [], onVerTicket, onVerSolicitud, inline = false }) {
  const isDark = T.isDark;
  // Claves marcadas como nuevas (true mientras dura la animación) y claves ya vistas.
  const [nuevos, setNuevos] = useState({});
  const vistos = useRef(null);

  // Mezclar tickets (en proceso) y solicitudes (activas) por prioridad
  const grupos = {};
  PRIORIDADES.forEach(p => { grupos[p.id] = []; });

  tickets
    .filter(t => t.estatus === 'En proceso' || t.estatus === 'En Proceso')
    .forEach(t => { if (grupos[t.prioridad]) grupos[t.prioridad].push({ ...t, _tipo: 'ticket' }); });

  solicitudes
    .filter(s => !ESTATUS_CERRADOS_KANBAN.has(s.estatus))
    .forEach(s => { if (grupos[s.prioridad]) grupos[s.prioridad].push({ ...s, _tipo: 'insumo' }); });

  // Detectar llegadas: lo que aparece después de la primera carga se anima.
  const clavesTexto = PRIORIDADES.flatMap(p => grupos[p.id].map(claveKanban)).join('|');
  useEffect(() => {
    const claves = clavesTexto ? clavesTexto.split('|') : [];
    if (vistos.current === null) { vistos.current = new Set(claves); return; }
    const llegadas = claves.filter(k => !vistos.current.has(k));
    claves.forEach(k => vistos.current.add(k));
    if (llegadas.length === 0 || llegadas.length > MAX_LLEGADAS_ANIMADAS) return;
    setNuevos(prev => ({ ...prev, ...Object.fromEntries(llegadas.map(k => [k, true])) }));
    setTimeout(() => setNuevos(prev => {
      const n = { ...prev };
      llegadas.forEach(k => { delete n[k]; });
      return n;
    }), DURACION_NUEVO_MS);
  }, [clavesTexto]);

  const columnas = PRIORIDADES.map(prioridad => {
    const items     = grupos[prioridad.id];
    const bgCol     = isDark ? '#141720' : T.surface;
    const borderCol = isDark ? 'rgba(255,255,255,0.08)' : T.border;
    const total     = items.length;
    const hayNuevos = items.some(i => nuevos[claveKanban(i)]);

    return (
      <div key={prioridad.id}
        className="flex flex-col rounded-xl overflow-hidden w-full"
        style={{ background: bgCol, border: `1px solid ${borderCol}`,
          boxShadow: isDark ? '0 4px 20px rgba(0,0,0,0.4)' : '0 1px 6px rgba(0,0,0,0.06)' }}>
        <div className="px-3 py-2 flex items-center justify-between flex-shrink-0"
          style={{ background: isDark ? 'rgba(255,255,255,0.03)' : T.surfaceAlt,
            borderBottom: `1px solid ${borderCol}` }}>
          <div className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full" style={{ background: prioridad.color }} />
            <span className="text-[calc(11px+var(--fs-boost))] font-bold" style={{ color: prioridad.color }}>{prioridad.label}</span>
          </div>
          <span className={`px-1.5 py-0.5 rounded-full text-[calc(9px+var(--fs-boost))] font-bold${hayNuevos ? ' kanban-contador' : ''}`}
            style={{ background: isDark ? prioridad.bgDark : prioridad.bg, color: prioridad.color }}>
            {total}
          </span>
        </div>
        <div className="p-2 flex flex-col gap-1.5"
          style={{ minHeight: total === 0 ? 0 : '60px' }}>
          {total === 0 ? (
            <div className="flex items-center justify-center py-1">
              <p className="text-[calc(11px+var(--fs-boost))]" style={{ color: T.textFaint }}>Sin elementos</p>
            </div>
          ) : items.map(item => {
            const esInsumo = item._tipo === 'insumo';
            const cardBorder = esInsumo
              ? (isDark ? 'rgba(59,130,246,0.35)' : 'rgba(59,130,246,0.3)')
              : borderCol;
            const cardBg = esInsumo
              ? (isDark ? 'rgba(59,130,246,0.06)' : 'rgba(59,130,246,0.03)')
              : (isDark ? 'rgba(255,255,255,0.05)' : T.bg);

            return esInsumo ? (
              // ── Card de INSUMO ──────────────────────────────────────
              <div key={`sol-${item.id_solicitud}`}
                {...tarjetaClicable(onVerSolicitud && (() => onVerSolicitud(item)),
                  `Abrir solicitud ${item.folio_solicitud}: ${item.insumos_nombres || "sin insumos"}`)}
                className={`p-2 rounded-lg flex flex-col gap-1${onVerSolicitud ? ' cursor-pointer transition-all hover:scale-[1.01] active:scale-95' : ''}${nuevos[`sol-${item.id_solicitud}`] ? ' kanban-nuevo' : ''}`}
                style={{ background: cardBg, border: `1px solid ${cardBorder}`,
                  boxShadow: isDark ? '0 2px 8px rgba(0,0,0,0.3)' : '0 1px 4px rgba(59,130,246,0.08)' }}>
                <div className="flex items-center justify-between gap-1">
                  <div className="flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full flex-shrink-0" style={{ background: prioridad.color }} />
                    <span className="text-[calc(9px+var(--fs-boost))] font-mono font-black" style={{ color: '#3b82f6' }}>
                      #{item.folio_solicitud}
                    </span>
                    {nuevos[`sol-${item.id_solicitud}`] && <BadgeNuevo />}
                  </div>
                  <span className="flex items-center gap-0.5 px-1 py-0.5 rounded-full text-[calc(9px+var(--fs-boost))] font-black flex-shrink-0"
                    style={{ background: isDark ? 'rgba(59,130,246,0.2)' : '#dbeafe',
                      color: '#3b82f6', border: '1px solid rgba(59,130,246,0.35)' }}>
                    <Package size={7} />INSUMO
                  </span>
                </div>
                <p className="text-[calc(9px+var(--fs-boost))] font-semibold leading-snug line-clamp-2" style={{ color: T.text }}>
                  {item.insumos_nombres || '—'}
                </p>
                <div className="pt-1 flex items-center justify-between"
                  style={{ borderTop: `1px solid ${cardBorder}` }}>
                  <span className="text-[calc(9px+var(--fs-boost))] truncate max-w-[60%]" style={{ color: T.textMuted }}>
                    {item.nombre_empleado || '—'}
                  </span>
                  <span className="text-[calc(9px+var(--fs-boost))] font-semibold flex-shrink-0" style={{ color: T.textFaint }}>
                    {item.fecha
                      ? diaMes(item.fecha)
                      : '—'}
                  </span>
                </div>
              </div>
            ) : (
              // ── Card de TICKET ──────────────────────────────────────
              <div key={`tk-${item.id_ticket}`}
                className={`p-2 rounded-lg cursor-pointer transition-all hover:scale-[1.01] active:scale-95 flex flex-col gap-1${nuevos[`tk-${item.id_ticket}`] ? ' kanban-nuevo' : ''}`}
                style={{ background: cardBg, border: `1px solid ${cardBorder}`,
                  boxShadow: isDark ? '0 2px 8px rgba(0,0,0,0.3)' : '0 1px 4px rgba(0,0,0,0.06)' }}
                {...tarjetaClicable(() => onVerTicket(item), `Abrir ticket ${item.folio_ticket}: ${item.titulo}`)}>
                <div className="flex items-center justify-between gap-1">
                  <div className="flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full flex-shrink-0" style={{ background: prioridad.color }} />
                    <span className="text-[calc(9px+var(--fs-boost))] font-mono font-black" style={{ color: T.orange }}>
                      #{item.folio_ticket}
                    </span>
                    {nuevos[`tk-${item.id_ticket}`] && <BadgeNuevo />}
                  </div>
                  <img src={isDark ? '/assets/img/logo%20blanco.png' : '/assets/img/logo%20negro.png'}
                    alt="" className="h-3 object-contain opacity-50" />
                </div>
                <p className="text-[calc(9px+var(--fs-boost))] font-semibold leading-snug line-clamp-2" style={{ color: T.text }}>
                  {item.titulo}
                </p>
                <div className="pt-1 flex items-center justify-between"
                  style={{ borderTop: `1px solid ${cardBorder}` }}>
                  <span className="text-[calc(9px+var(--fs-boost))] truncate max-w-[60%]" style={{ color: T.textMuted }}>
                    {item.nombre_empleado || '—'}
                  </span>
                  <span className="text-[calc(9px+var(--fs-boost))] font-semibold flex-shrink-0" style={{ color: T.textFaint }}>
                    {item.fecha_subido
                      ? diaMes(item.fecha_subido)
                      : '—'}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  });

  if (inline) return (
    <>
      <style>{ESTILOS_KANBAN}</style>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2" style={{ minWidth: 0 }}>
        {columnas}
      </div>
    </>
  );
  return (
    <>
      <style>{ESTILOS_KANBAN}</style>
      <div className="overflow-x-auto pb-2">
        <div className="flex gap-3" style={{ minWidth: 'max-content' }}>{columnas}</div>
      </div>
    </>
  );
}

export function PanelDerecho({ T, nombre, departamento, sucursal, tickets = [], totalArea = 0, etiquetaRol = "Activo", fotoUrl = null }) {
  const isDark    = T.isDark;
  const iniciales = (nombre || "").split(" ").filter(Boolean).slice(0, 2).map(p => p[0]?.toUpperCase() || "").join("");
  const total     = tickets.length;
  const enProceso = tickets.filter(t => t.estatus === "En proceso").length;
  const resueltos = tickets.filter(t => t.estatus === "Resuelto").length;
  const tasaRes   = total > 0 ? Math.round((resueltos / total) * 100) : 0;

  const hoy = new Date().toDateString();
  const abiertosHoy = tickets.filter(t => new Date(t.fecha_subido).toDateString() === hoy).length;
  const vencidos = tickets.filter(t => {
    if (t.estatus === "Resuelto") return false;
    const diff = (Date.now() - new Date(t.fecha_subido)) / 36e5;
    return diff > 48;
  }).length;

  const stats = [
    { label: "Abiertos hoy", valor: abiertosHoy, color: "#3b82f6", bgL: "#eff6ff", bgD: "rgba(37,99,235,0.15)",  icon: TrendingUp  },
    { label: "En proceso",   valor: enProceso,   color: "#F47920", bgL: "#fff7ed", bgD: "rgba(244,121,32,0.15)", icon: Clock        },
    { label: "Vencidos",     valor: vencidos,    color: "#dc2626", bgL: "#fef2f2", bgD: "rgba(220,38,38,0.15)",  icon: CheckCircle2 },
  ];

  return (
    <aside className="hidden lg:flex flex-shrink-0 flex-col sticky top-0 h-screen"
      style={{ width: "var(--panel-r-w)", background: T.surface, borderLeft: `1px solid ${T.border}` }}>

      {/* Separador entre bloques — mismo ritmo en toda la barra */}
      <div className="flex flex-col flex-1 min-h-0 overflow-y-auto">

        {/* -- PERFIL -- */}
        <div className="flex-shrink-0 px-3.5 py-4" style={{ borderBottom: `1px solid ${T.border}` }}>
          <div className="flex flex-col items-center text-center gap-2">
            <div className="flex-shrink-0"
              style={{ outline: `2px solid ${T.orange}`, boxShadow: `0 0 0 3px ${isDark ? "rgba(244,121,32,0.15)" : "rgba(244,121,32,0.1)"}`, borderRadius: "50%" }}>
              <FotoPerfil src={fotoUrl} nombre={nombre} size={40} borde={T.surface} fondo={isDark ? "rgba(244,121,32,0.18)" : "rgba(244,121,32,0.10)"} colorTexto={T.orange} relleno={isDark ? 4 : 0}>
                {iniciales ? null : <User size={16} style={{ color: T.textFaint }} />}
              </FotoPerfil>
            </div>
            <div className="w-full min-w-0">
              <p className="text-[calc(10px+var(--fs-boost))] font-bold leading-tight truncate" style={{ color: T.text }} title={nombre || ""}>
                {nombre || "—"}
              </p>
              <p className="text-[calc(9px+var(--fs-boost))] leading-tight mt-0.5 truncate" style={{ color: T.textMuted }} title={departamento || ""}>
                {departamento || "—"}
              </p>
              <p className="text-[calc(9px+var(--fs-boost))] leading-tight mt-px truncate" style={{ color: T.textFaint }} title={sucursal || ""}>
                {sucursal || "—"}
              </p>
            </div>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[calc(9px+var(--fs-boost))] font-semibold self-center"
              style={{ background: isDark ? "rgba(22,163,74,0.18)" : "#f0fdf4", color: "#16a34a", border: `1px solid rgba(22,163,74,0.3)` }}>
              <span style={{ width: "5px", height: "5px", borderRadius: "50%", background: "#16a34a", flexShrink: 0 }} />
              Activo
            </span>
          </div>
        </div>

        {/* -- RELOJ -- */}
        <div className="flex-shrink-0 px-3.5 py-3" style={{ borderBottom: `1px solid ${T.border}` }}>
          <p className="text-[calc(9px+var(--fs-boost))] font-bold uppercase tracking-widest mb-1.5" style={{ color: T.textFaint }}>Fecha y hora</p>
          <RelojFecha T={T} />
        </div>

        {/* -- MÉTRICAS -- */}
        <div className="flex-shrink-0 px-3.5 py-3 flex flex-col gap-2.5" style={{ borderBottom: `1px solid ${T.border}` }}>
          <p className="text-[calc(9px+var(--fs-boost))] font-bold uppercase tracking-widest" style={{ color: T.textFaint }}>Mis estadísticas</p>
          <div className="grid gap-1.5" style={{ gridTemplateColumns: "repeat(3, minmax(0, 1fr))" }}>
            {stats.map((s, i) => (
              <div key={i} className="flex flex-col items-center justify-center py-2 gap-1 rounded-lg"
                style={{ background: isDark ? s.bgD : s.bgL, border: `1px solid ${isDark ? "rgba(255,255,255,0.08)" : T.border}`, minWidth: 0 }}>
                <s.icon size={12} style={{ color: s.color, flexShrink: 0 }} />
                <span className="font-black leading-none" style={{ color: s.color, fontSize: FS.titulo }}>{s.valor}</span>
                <span className="font-medium text-center leading-tight px-0.5" style={{ color: T.textFaint, fontSize: FS.etiqueta }}>{s.label}</span>
              </div>
            ))}
          </div>
          <div className="px-2.5 py-2 rounded-lg"
            style={{ background: isDark ? "rgba(22,163,74,0.08)" : "#f0fdf4", border: `1px solid ${isDark ? "rgba(22,163,74,0.2)" : "#bbf7d0"}` }}>
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[calc(9px+var(--fs-boost))] font-semibold" style={{ color: T.textMuted }}>Tasa de resolución</span>
              <span className="text-[calc(12px+var(--fs-boost))] font-black" style={{ color: "#16a34a" }}>{total > 0 ? `${tasaRes}%` : "—"}</span>
            </div>
            <div className="h-1.5 rounded-full overflow-hidden" style={{ background: isDark ? "rgba(255,255,255,0.08)" : "#dcfce7" }}>
              <div className="h-full rounded-full transition-all duration-700"
                style={{ width: `${tasaRes}%`, background: "linear-gradient(90deg, #16a34a, #4ade80)" }} />
            </div>
          </div>
        </div>

        {/* -- CALENDARIO -- */}
        <div className="flex-shrink-0 px-3.5 py-3 flex flex-col gap-1.5">
          <p className="text-[calc(9px+var(--fs-boost))] font-bold uppercase tracking-widest" style={{ color: T.textFaint }}>Calendario</p>
          <div className="rounded-lg overflow-hidden" style={{ border: `1px solid ${T.border}`, background: T.surface }}>
            <div className="px-2 py-2">
              <Calendario T={T} />
            </div>
          </div>
        </div>

      </div>
    </aside>
  );
}


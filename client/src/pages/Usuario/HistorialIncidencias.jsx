/**
 * HistorialIncidencias.jsx
 *
 * Historial de tickets del propio empleado con filtros, paginación y
 * exportación.
 *
 * Export default: HistorialIncidencias
 * Props: T, usuario.
 * Endpoint: GET /api/tickets/empleado/:id_empleado.
 *
 * @module client/pages/Usuario/HistorialIncidencias
 * @requires react
 * @requires lucide-react
 * @requires ../../services/api-client.js
 * @requires ../../hooks/use-auto-refresh.js
 * @requires ../../components/FiltrosToolbar.jsx
 * @requires ../../components/Card.jsx
 * @requires ../../components/Modal.jsx
 * @requires ../../components/Paginacion.jsx
 * @requires ../print/PrintReportePage.tsx
 * @requires ../../utils/tipografia.js
 * @exports HistorialIncidencias (default)
 */
import { useState, useEffect, useCallback, useRef } from "react";
import { Eye, Inbox, FileDown, Star } from "lucide-react";
import { apiFetch } from '../../services/api-client.js';
import { useAutoRefresh } from '../../hooks/use-auto-refresh.js';
import FiltrosToolbar from '../../components/FiltrosToolbar.jsx';
import { useCardStyles } from '../../components/Card.jsx';
import Modal from '../../components/Modal.jsx';
import Paginacion from '../../components/Paginacion.jsx';
import { InlineAlert } from '../../components/Feedback.jsx';
import { abrirReporteLista } from '../print/PrintReportePage.tsx';

import { FS } from '../../utils/tipografia.js';
import { fechaCorta, mesAnio } from '../../utils/fechas.js';
const PCOLOR = { Urgente:"#dc2626", Alta:"#ea580c", Media:"#ca8a04", Baja:"#16a34a" };

function Estrellas({ n, isDark }) {
  return (
    <div className="flex items-center gap-0.5">
      {[1,2,3,4,5].map(i => (
        <Star key={i} size={10} fill={i<=n?"#f59e0b":"none"}
          style={{ color: i<=n?"#f59e0b":isDark?"rgba(255,255,255,0.15)":"#d1d5db" }} />
      ))}
    </div>
  );
}

export default function HistorialIncidencias({ T, usuario = {}, onVerTicket, onRecargarRef }) {
  const isDark = T.isDark;
  const [tickets,      setTickets]      = useState([]);
  const [page,         setPage]         = useState(1);
  const [,             setPages]        = useState(1);
  const [limit,        setLimit]        = useState(25);
  const [totalCount,   setTotalCount]   = useState(0);
  const [categoriasOpts, setCategoriasOpts] = useState([]);
  const [filtros,      setFiltros]      = useState({ busqueda:"", estatus:"Todos", prioridad:"Todos", categoria:"Todos" });
  const [modalReporte, setModalReporte] = useState(false);
  const [paramReporte, setParamReporte] = useState({ fecha_inicio:"", fecha_fin:"", periodo:"mensual" });
  const [cargando,     setCargando]     = useState(false);
  const [statsGlobal,  setStatsGlobal]  = useState({ resueltos:0, activos:0, noRes:0, nCalif:0, promedio:null });
  const [errorCarga,   setErrorCarga]   = useState(null);

  const filtrosRef = useRef(filtros);
  filtrosRef.current = filtros;

  const cargar = useCallback((f, p = 1, l = 25) => {
    if (!usuario?.id_empleado) return;
    setCargando(true);
    const qs = new URLSearchParams({ limit: l, page: p });
    if (f.busqueda)                             qs.set("q",         f.busqueda);
    if (f.estatus   && f.estatus   !== "Todos") qs.set("estatus",   f.estatus);
    if (f.prioridad && f.prioridad !== "Todos") qs.set("prioridad", f.prioridad);
    if (f.categoria && f.categoria !== "Todos") qs.set("categoria", f.categoria);
    apiFetch(`/api/tickets/empleado/${usuario.id_empleado}?${qs}`)
      .then(r => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then(d => {
        setErrorCarga(null);
        const lista = Array.isArray(d) ? d : (Array.isArray(d?.data) ? d.data : []);
        setTickets(prev => JSON.stringify(prev) === JSON.stringify(lista) ? prev : lista);
        if (!Array.isArray(d) && typeof d.total === "number") {
          setTotalCount(d.total);
          setPages(d.pages || Math.max(1, Math.ceil(d.total / l)));
        } else {
          setTotalCount(lista.length);
          setPages(1);
        }
      })
      .catch(() => setErrorCarga("No se pudieron cargar tus reportes. Revisa tu conexión e inténtalo de nuevo."))
      .finally(() => setCargando(false));
  }, [usuario?.id_empleado]);

  const filtrosStr = JSON.stringify(filtros);
  useEffect(() => { cargar(filtros, page, limit); }, [filtrosStr, page, limit]); // eslint-disable-line

  useEffect(() => {
    if (onRecargarRef) onRecargarRef.current = () => cargar(filtrosRef.current, page, limit);
  }, [onRecargarRef, cargar, page, limit]);

  useAutoRefresh(() => cargar(filtrosRef.current, page, limit), 120000, [page, limit], { inmediato: false });

  // Totales y categorías calculados en el servidor (antes se bajaban hasta 2000
  // tickets para contarlos, pero el servidor corta en 200 y los totales salían mal).
  useEffect(() => {
    if (!usuario?.id_empleado) return;
    apiFetch(`/api/tickets/empleado/${usuario.id_empleado}/resumen`)
      .then(r => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then(d => {
        setCategoriasOpts(d.categorias ?? []);
        setStatsGlobal({
          resueltos: d.resueltos, activos: d.activos, noRes: d.no_resueltos,
          nCalif: d.calificaciones?.cantidad ?? 0, promedio: d.calificaciones?.promedio ?? null,
        });
      })
      .catch(() => {}); // la lista principal ya muestra el aviso si el servidor no responde
  }, [usuario?.id_empleado]);

  const total     = totalCount;
  const resueltos = statsGlobal.resueltos;
  const activos   = statsGlobal.activos;
  const noRes     = statsGlobal.noRes;
  const nCalif    = statsGlobal.nCalif;
  const promedio  = statsGlobal.promedio ?? 0;
  const pctSat    = nCalif > 0 ? Math.round((promedio / 5) * 100) : 0;
  const satColor  = pctSat >= 75 ? "#16a34a" : pctSat >= 50 ? "#ca8a04" : "#dc2626";

  const toOpts = arr => ["Todos", ...arr];
  const camposFiltro = [
    { key:"busqueda",  label:"Búsqueda Rápida", type:"search",  placeholder:"Título o folio...", debounce:300 },
    { key:"estatus",   label:"Estatus",          type:"select",  opts:["Todos","Resuelto","En proceso","No Resuelto"] },
    { key:"prioridad", label:"Prioridad",         type:"select",  opts:["Todos","Urgente","Alta","Media","Baja"] },
    { key:"categoria", label:"Categoría",         type:"select",  opts:toOpts(categoriasOpts) },
  ];

  const limpiar = () => { setFiltros({ busqueda:"", estatus:"Todos", prioridad:"Todos", categoria:"Todos" }); setPage(1); };
  const hayFiltros = filtros.busqueda || filtros.estatus!=="Todos" || filtros.prioridad!=="Todos" || filtros.categoria!=="Todos";
  const handleFiltroChange = (k, v) => { setFiltros(p => ({...p,[k]:v})); setPage(1); };

  const fmt = d => fechaCorta(d);

  const labelPeriodo = () => {
    const ahora = new Date();
    const { periodo } = paramReporte;
    if (periodo === "diario")  return `Día ${fechaCorta(ahora)}`;
    if (periodo === "semanal") {
      const lunes = new Date(ahora); lunes.setDate(ahora.getDate() - ahora.getDay() + 1);
      const domingo = new Date(lunes); domingo.setDate(lunes.getDate() + 6);
      return `Semana ${fechaCorta(lunes)} – ${fechaCorta(domingo)}`;
    }
    if (periodo === "mensual") return `Mes ${mesAnio(ahora)}`;
    if (periodo === "anual")   return `Año ${ahora.getFullYear()}`;
    return "";
  };

  const generarReporte = () => {
    const { fecha_inicio, fecha_fin, periodo } = paramReporte;
    const ahoraDate = new Date();
    const datos = tickets.filter(t => {
      if (!t.fecha_subido) return false;
      const f = new Date(t.fecha_subido);
      if (fecha_inicio && fecha_fin) {
        return f >= new Date(fecha_inicio+"T00:00:00") && f <= new Date(fecha_fin+"T23:59:59");
      }
      if (periodo === "diario")  return f.toDateString() === ahoraDate.toDateString();
      if (periodo === "semanal") {
        const lunes = new Date(ahoraDate); lunes.setDate(ahoraDate.getDate() - ((ahoraDate.getDay()+6)%7)); lunes.setHours(0,0,0,0);
        const domingo = new Date(lunes); domingo.setDate(lunes.getDate()+6); domingo.setHours(23,59,59,999);
        return f >= lunes && f <= domingo;
      }
      if (periodo === "mensual") return f.getMonth()===ahoraDate.getMonth() && f.getFullYear()===ahoraDate.getFullYear();
      if (periodo === "anual")   return f.getFullYear()===ahoraDate.getFullYear();
      return true;
    });
    const fmtDate  = d => fechaCorta(d);
    const periodo2 = fecha_inicio && fecha_fin ? `${fmtDate(fecha_inicio)} – ${fmtDate(fecha_fin)}` : labelPeriodo();
    const nombreEmpleado = [usuario?.nombre, usuario?.ap_paterno, usuario?.ap_materno].filter(Boolean).join(" ") || null;
    setModalReporte(false);
    abrirReporteLista({ tipo: "incidencias", periodo: periodo2, datos, ...(nombreEmpleado ? { nombreEmpleado } : {}) });
  };

  const { card, hdr } = useCardStyles(T);

  return (
    <>
    <div className="flex flex-col h-full" style={{ background:T.bg, overflow:"hidden" }}>
      <div className="w-full px-1.5 pt-1.5 pb-4 flex flex-col gap-1.5 flex-1 min-h-0"
        style={{ overflowY:"auto", overflowX:"hidden", WebkitOverflowScrolling:"touch" }}>

        {/* ── KPIs ── */}
        <div className="grid grid-cols-12 gap-1.5" style={{ flexShrink:0 }}>

          {/* Satisfacción */}
          <div className="col-span-6 sm:col-span-6 lg:col-span-3 rounded-xl overflow-hidden relative" style={card}>
            <div className="absolute inset-0 opacity-[0.03] pointer-events-none"
              style={{ background:`radial-gradient(circle at 80% 20%, ${satColor}, transparent 60%)` }}/>
            <div className="h-0.5" style={{ background:`linear-gradient(90deg,${satColor},${satColor}33)` }}/>
            <div className="p-2 sm:p-3 flex flex-col gap-1 sm:gap-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1">
                  <div className="w-1 h-2.5 rounded-full" style={{ background:satColor }}/>
                  <p className="text-[calc(9px+var(--fs-boost))] font-black uppercase tracking-widest" style={{ color:T.textMuted }}>Satisfacción</p>
                </div>
                <span className="text-[calc(9px+var(--fs-boost))] font-bold px-1.5 py-0.5 rounded-full"
                  style={{ background:`${satColor}15`, color:satColor, border:`1px solid ${satColor}30` }}>
                  {pctSat>=75?"Excelente":pctSat>=50?"Regular":"Bajo"}
                </span>
              </div>
              <div className="flex items-end gap-2">
                <span className="text-[calc(18px+var(--fs-boost))] font-black leading-none" style={{ color:satColor }}>{pctSat}%</span>
                <div className="flex flex-col gap-1 mb-0.5 flex-1">
                  <div className="h-1.5 rounded-full overflow-hidden" style={{ background:T.border }}>
                    <div className="h-full rounded-full transition-all duration-1000"
                      style={{ width:`${pctSat}%`, background:`linear-gradient(90deg,${satColor},${satColor}88)`, boxShadow:`0 0 6px ${satColor}55` }}/>
                  </div>
                  <div className="flex items-center gap-0.5">
                    {[1,2,3,4,5].map(i => (
                      <Star key={i} size={9} fill={i<=Math.round(promedio)?"#f59e0b":"none"}
                        style={{ color:i<=Math.round(promedio)?"#f59e0b":T.textFaint }}/>
                    ))}
                    <span className="text-[calc(9px+var(--fs-boost))] ml-1 font-semibold" style={{ color:T.textFaint }}>{nCalif} calif.</span>
                  </div>
                </div>
              </div>
              <div className="pt-1 flex items-center justify-between" style={{ borderTop:`1px solid ${T.border}` }}>
                <span className="text-[calc(9px+var(--fs-boost))]" style={{ color:T.textFaint }}>Promedio</span>
                <span className="text-[calc(9px+var(--fs-boost))] font-black" style={{ color:satColor }}>
                  {nCalif>0?promedio.toFixed(1):"-"} / 5
                </span>
              </div>
            </div>
          </div>

          {/* KPIs numéricos */}
          <div className="col-span-6 sm:col-span-6 lg:col-span-3 grid grid-cols-2 gap-1.5">
            {[
              { label:"Total",       val:total,    color:T.orange,  sub:`${activos} activos`,    subColor:"#ea580c" },
              { label:"En Proceso",  val:activos,  color:"#ea580c", sub:`${Math.round(activos/Math.max(total,1)*100)}% del total`, subColor:T.textFaint },
              { label:"Resueltos",   val:resueltos,color:"#16a34a", sub:`${Math.round(resueltos/Math.max(total,1)*100)}% tasa`,    subColor:"#16a34a" },
              { label:"Sin Resolver",val:noRes,    color:"#dc2626", sub:`${Math.round(noRes/Math.max(total,1)*100)}% del total`,   subColor:"#dc2626" },
            ].map(({label,val,color,sub,subColor}) => (
              <div key={label} className="rounded-lg p-1.5 sm:p-2 flex flex-col gap-0.5 sm:gap-1 relative overflow-hidden" style={card}>
                <div className="absolute top-0 left-0 right-0 h-0.5" style={{ background:`linear-gradient(90deg,${color},${color}33)` }}/>
                <p className="text-[calc(9px+var(--fs-boost))] font-black uppercase tracking-wider leading-tight" style={{ color:T.textMuted }}>{label}</p>
                <span className="text-[calc(18px+var(--fs-boost))] font-black leading-none" style={{ color }}>{val}</span>
                <div className="h-1 rounded-full overflow-hidden" style={{ background:T.border }}>
                  <div className="h-full rounded-full transition-all duration-700"
                    style={{ width:`${total>0?Math.round(val/total*100):0}%`, background:color, boxShadow:`0 0 4px ${color}44` }}/>
                </div>
                <span className="text-[calc(9px+var(--fs-boost))] font-semibold" style={{ color:subColor }}>{sub}</span>
              </div>
            ))}
          </div>

          {/* Por Prioridad */}
          <div className="col-span-12 sm:col-span-6 lg:col-span-3 rounded-xl overflow-hidden" style={{ ...card, flexShrink:0 }}>
            <div className="px-3 py-2 flex items-center gap-1.5" style={hdr}>
              <div className="w-1 h-3 rounded-full" style={{ background:T.orange }}/>
              <p className="text-[calc(9px+var(--fs-boost))] font-black uppercase tracking-widest" style={{ color:T.textMuted }}>Por Prioridad</p>
            </div>
            <div className="p-3 flex flex-col gap-2">
              {[{l:"Urgente",c:"#dc2626"},{l:"Alta",c:"#ea580c"},{l:"Media",c:"#ca8a04"},{l:"Baja",c:"#16a34a"}].map(({l,c}) => {
                const n   = tickets.filter(t=>t.prioridad===l).length;
                const pct = total>0?Math.round(n/total*100):0;
                return (
                  <div key={l} className="flex items-center gap-2">
                    <span className="w-1.5 h-1.5 rounded-full flex-shrink-0" style={{ background:c, boxShadow:`0 0 4px ${c}88` }}/>
                    <span className="text-[calc(10px+var(--fs-boost))] font-semibold w-14 flex-shrink-0" style={{ color:T.text }}>{l}</span>
                    <div className="flex-1 h-2 rounded-full overflow-hidden" style={{ background:isDark?"rgba(255,255,255,0.06)":`${c}15` }}>
                      <div className="h-full rounded-full transition-all duration-700"
                        style={{ width:`${pct>0?Math.max(pct,5):0}%`, background:c, boxShadow:`0 0 4px ${c}55` }}/>
                    </div>
                    <span className="text-[calc(10px+var(--fs-boost))] font-black w-5 text-right flex-shrink-0" style={{ color:c }}>{n}</span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Top Categorías */}
          <div className="col-span-12 sm:col-span-6 lg:col-span-3 rounded-xl overflow-hidden" style={{ ...card, flexShrink:0 }}>
            <div className="px-3 py-2 flex items-center gap-1.5" style={hdr}>
              <div className="w-1 h-3 rounded-full" style={{ background:T.orange }}/>
              <p className="text-[calc(9px+var(--fs-boost))] font-black uppercase tracking-widest" style={{ color:T.textMuted }}>Top Categorías</p>
            </div>
            <div className="p-3 flex flex-col gap-2">
              {(() => {
                const conteo = {};
                tickets.forEach(t => { if(t.nombre_categoria) conteo[t.nombre_categoria]=(conteo[t.nombre_categoria]||0)+1; });
                const top = Object.entries(conteo).sort((a,b)=>b[1]-a[1]).slice(0,4);
                const max = top[0]?.[1]||1;
                const colors = [T.orange,"#3b82f6","#8b5cf6","#16a34a"];
                return top.length===0
                  ? <p className="text-[calc(9px+var(--fs-boost))]" style={{ color:T.textFaint }}>Sin datos</p>
                  : top.map(([cat,n],idx) => (
                    <div key={cat} className="flex items-center gap-2">
                      <span className="text-[calc(9px+var(--fs-boost))] font-black w-3 flex-shrink-0 text-center" style={{ color:colors[idx] }}>#{idx+1}</span>
                      <span className="text-[calc(10px+var(--fs-boost))] font-semibold flex-1 truncate" style={{ color:T.text }}>{cat}</span>
                      <div className="w-12 h-2 rounded-full overflow-hidden flex-shrink-0" style={{ background:T.border }}>
                        <div className="h-full rounded-full transition-all duration-700"
                          style={{ width:`${Math.round(n/max*100)}%`, background:colors[idx], boxShadow:`0 0 4px ${colors[idx]}55` }}/>
                      </div>
                      <span className="text-[calc(10px+var(--fs-boost))] font-black w-4 text-right flex-shrink-0" style={{ color:colors[idx] }}>{n}</span>
                    </div>
                  ));
              })()}
            </div>
          </div>

        </div>

        {/* ── Filtros ── */}
        <div style={{ flexShrink:0 }}>
        <FiltrosToolbar campos={camposFiltro} valores={filtros} onChange={handleFiltroChange} onLimpiar={limpiar} T={T}>
          <button onClick={() => setModalReporte(true)}
            style={{ display:"flex", alignItems:"center", gap:"5px", padding:"5px 12px", borderRadius:"4px",
              fontSize: FS.cuerpo, fontWeight:700, background:"#F47920", color:"#fff", border:"none", cursor:"pointer",
              whiteSpace:"nowrap", transition:"filter 0.15s" }}
            onMouseEnter={e => e.currentTarget.style.filter="brightness(1.08)"}
            onMouseLeave={e => e.currentTarget.style.filter="none"}>
            <FileDown size={13} strokeWidth={2.5}/> Generar Reporte
          </button>
        </FiltrosToolbar>
        </div>

        <div className="rounded-xl overflow-hidden flex flex-col" style={{ ...card, flex:"1 1 0", minHeight:"320px" }}>
          <div className="flex items-center justify-between px-4 py-3 flex-shrink-0" style={hdr}>
            <div className="flex items-center gap-1.5">
              <div className="w-0.5 h-3.5 rounded-full" style={{ background:T.orange }}/>
              <p className="text-[calc(9px+var(--fs-boost))] font-black uppercase tracking-widest" style={{ color:T.textMuted }}>Mis Incidencias</p>
            </div>
            <div className="flex items-center gap-2">
              {cargando && (
                <svg className="animate-spin" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke={T.orange} strokeWidth="2.5"><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>
              )}
              <span className="text-[calc(9px+var(--fs-boost))] font-bold px-2 py-0.5 rounded-full"
                style={{ background:T.bg, color:T.textMuted, border:`1px solid ${T.border}` }}>
                {totalCount} resultado{totalCount!==1?"s":""}
              </span>
            </div>
          </div>

          {errorCarga && (
            <div className="p-2 flex-shrink-0">
              <InlineAlert T={T} type="error" message={errorCarga}
                accion={{ etiqueta: "Reintentar", onClick: () => cargar(filtrosRef.current, page, limit) }} />
            </div>
          )}

          {/* Móvil y Tablet (<1024px) */}
          <div className="flex flex-col gap-2 p-2 lg:hidden" style={{ overflowY:"auto", flex:"1 1 0", minHeight:0, WebkitOverflowScrolling:"touch" }}>
            {tickets.length === 0 && !errorCarga
              ? <div className="flex flex-col items-center justify-center py-8 gap-2">
                  <Inbox size={20} style={{ color:T.textFaint }}/>
                  <p className="text-[calc(11px+var(--fs-boost))] font-bold" style={{ color:T.textMuted }}>{hayFiltros?"Sin resultados":"Aún no tienes reportes"}</p>
                  <p className="text-[calc(10px+var(--fs-boost))] text-center px-4" style={{ color:T.textFaint }}>{hayFiltros ? "Prueba quitando o cambiando los filtros." : "Cuando tengas una falla, usa «Nuevo Reporte» y aquí podrás seguir su avance."}</p>
                </div>
              : tickets.map(t => {
                  const calNum = t.calificacion ? parseInt(t.calificacion) : 0;
                  const eBg    = t.estatus==="Resuelto"?(isDark?"rgba(22,163,74,0.15)":"#dcfce7"):t.estatus==="No Resuelto"?(isDark?"rgba(220,38,38,0.15)":"#fee2e2"):(isDark?"rgba(234,88,12,0.15)":"#ffedd5");
                  const eColor = t.estatus==="Resuelto"?"#16a34a":t.estatus==="No Resuelto"?"#dc2626":"#ea580c";
                  return (
                    <div key={t.id_ticket}
                      className="rounded-xl p-3 flex flex-col gap-2 active:scale-[0.98] transition-all cursor-pointer"
                      style={{ background:isDark?"rgba(255,255,255,0.04)":T.surfaceAlt, border:`1px solid ${T.border}` }}
                      onClick={() => onVerTicket?.(t)}>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[calc(10px+var(--fs-boost))] font-black" style={{ color:T.orange }}>{t.folio_ticket}</span>
                        <span className="px-2 py-0.5 rounded-full text-[calc(9px+var(--fs-boost))] font-bold" style={{ background:eBg, color:eColor }}>{t.estatus}</span>
                      </div>
                      <p className="text-[calc(11px+var(--fs-boost))] font-semibold leading-snug" style={{ color:T.text }}>{t.titulo}</p>
                      <div className="flex items-center justify-between">
                        <span className="flex items-center gap-1 text-[calc(10px+var(--fs-boost))] font-bold">
                          <span className="w-2 h-2 rounded-full" style={{ background:PCOLOR[t.prioridad]||"#94a3b8" }}/>
                          <span style={{ color:PCOLOR[t.prioridad]||T.textMuted }}>{t.prioridad}</span>
                        </span>
                        <span className="text-[calc(10px+var(--fs-boost))]" style={{ color:T.textFaint }}>{fmt(t.fecha_subido)}</span>
                      </div>
                      <div className="flex items-center justify-between pt-1" style={{ borderTop:`1px solid ${T.border}` }}>
                        <span className="text-[calc(9px+var(--fs-boost))]" style={{ color:T.textFaint }}>{t.nombre_categoria||"-"}</span>
                        {calNum>0 && <Estrellas n={calNum} isDark={isDark}/>}
                      </div>
                    </div>
                  );
                })
            }
          </div>

          {/* Desktop (≥1024px) */}
          <div className="hidden lg:flex lg:flex-col" style={{ overflowY:"auto", overflowX:"auto", flex:"1 1 0", minHeight:0 }}>
            <table className="w-full border-collapse" style={{ minWidth:"760px" }}>
              <thead className="sticky top-0 z-10">
                <tr style={{ background:isDark?"rgba(255,255,255,0.03)":T.surfaceAlt }}>
                  {["Folio","Título","Prioridad","Estatus","Categoría","Técnico","Fecha","Satisfacción",""].map((col,i) => (
                    <th key={i} className="text-left px-3 py-2 text-[calc(9px+var(--fs-boost))] font-black uppercase tracking-widest whitespace-nowrap"
                      style={{ color:T.textMuted, borderBottom:`1px solid ${T.border}` }}>
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {tickets.length===0 && !errorCarga
                  ? <tr><td colSpan={9}>
                      <div className="flex flex-col items-center justify-center py-12 gap-2">
                        <Inbox size={22} style={{ color:T.textFaint }}/>
                        <p className="text-[calc(11px+var(--fs-boost))] font-bold" style={{ color:T.textMuted }}>{hayFiltros?"Sin resultados":"Aún no tienes reportes"}</p>
                        <p className="text-[calc(10px+var(--fs-boost))] text-center px-4" style={{ color:T.textFaint }}>{hayFiltros ? "Prueba quitando o cambiando los filtros." : "Cuando tengas una falla, usa «Nuevo Reporte» y aquí podrás seguir su avance."}</p>
                      </div>
                    </td></tr>
                  : tickets.map((t,i) => {
                    const bgRow  = i%2===0?(isDark?"#141720":T.surface):(isDark?"#1c2030":T.surfaceAlt);
                    const calNum = t.calificacion?parseInt(t.calificacion):0;
                    const eBg    = t.estatus==="Resuelto"?(isDark?"rgba(22,163,74,0.15)":"#dcfce7"):t.estatus==="No Resuelto"?(isDark?"rgba(220,38,38,0.15)":"#fee2e2"):(isDark?"rgba(234,88,12,0.15)":"#ffedd5");
                    const eColor = t.estatus==="Resuelto"?"#16a34a":t.estatus==="No Resuelto"?"#dc2626":"#ea580c";
                    return (
                      <tr key={t.id_ticket} className="cursor-pointer transition-colors"
                        style={{ background:bgRow, borderBottom:`1px solid ${T.border}` }}
                        onMouseEnter={e => e.currentTarget.style.background=isDark?"rgba(244,121,32,0.05)":"rgba(244,121,32,0.03)"}
                        onMouseLeave={e => e.currentTarget.style.background=bgRow}
                        onClick={() => onVerTicket?.(t)}>
                        <td className="px-3 py-2 font-mono text-[calc(9px+var(--fs-boost))] font-bold" style={{ color:T.orange }}>{t.folio_ticket}</td>
                        <td className="px-3 py-2 text-[calc(10px+var(--fs-boost))] font-semibold" style={{ maxWidth:"180px" }}>
                          <span className="block truncate" style={{ color:T.text }}>{t.titulo}</span>
                        </td>
                        <td className="px-3 py-2">
                          <span className="flex items-center gap-1 text-[calc(10px+var(--fs-boost))] font-bold">
                            <span className="w-1.5 h-1.5 rounded-full flex-shrink-0" style={{ background:PCOLOR[t.prioridad]||"#94a3b8" }}/>
                            <span style={{ color:PCOLOR[t.prioridad]||T.textMuted }}>{t.prioridad}</span>
                          </span>
                        </td>
                        <td className="px-3 py-2">
                          <span className="px-2 py-0.5 rounded-full text-[calc(9px+var(--fs-boost))] font-bold"
                            style={{ background:eBg, color:eColor }}>{t.estatus}</span>
                        </td>
                        <td className="px-3 py-2 text-[calc(10px+var(--fs-boost))]" style={{ color:T.textMuted }}>{t.nombre_categoria||"-"}</td>
                        <td className="px-3 py-2 text-[calc(10px+var(--fs-boost))]" style={{ color:t.resuelto_por?T.text:T.textFaint }}>
                          {t.resuelto_por?(t.resuelto_por_np||t.resuelto_por.split(" ").filter(Boolean).slice(0,2).join(" ")):"-"}
                        </td>
                        <td className="px-3 py-2 text-[calc(10px+var(--fs-boost))] whitespace-nowrap" style={{ color:T.textMuted }}>{fmt(t.fecha_subido)}</td>
                        <td className="px-3 py-2">
                          {calNum>0 ? <Estrellas n={calNum} isDark={isDark}/> : <span className="text-[calc(9px+var(--fs-boost))]" style={{ color:T.textFaint }}>-</span>}
                        </td>
                        <td className="px-3 py-2">
                          <button onClick={e => { e.stopPropagation(); onVerTicket?.(t); }}
                            className="flex items-center gap-1 text-[calc(9px+var(--fs-boost))] font-bold px-2 py-1 rounded-lg transition-all hover:brightness-110 active:scale-95"
                            style={{ color:T.orange, background:"rgba(244,121,32,0.08)", border:"1px solid rgba(244,121,32,0.2)" }}>
                            <Eye size={10}/> Ver
                          </button>
                        </td>
                      </tr>
                    );
                  })
                }
              </tbody>
            </table>
          </div>
          {/* ── Paginación — componente compartido (misma barra que Historial de Insumos) ── */}
          <Paginacion
            page={page}
            onPageChange={setPage}
            total={totalCount}
            pageSize={limit}
            onPageSizeChange={setLimit}
            T={T}
            cargando={cargando}
          />
        </div>

      </div>
    </div>

    {/* ── Modal Reporte ── */}
    {modalReporte && (
      <Modal
        T={T}
        title="Parámetros del Reporte"
        onClose={() => setModalReporte(false)}
        onConfirm={generarReporte}
        confirmLabel="Generar Reporte"
        maxWidth="360px"
      >
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <label className="text-[calc(10px+var(--fs-boost))] font-bold uppercase tracking-wider" style={{ color:T.textMuted }}>Período rápido</label>
            <div className="grid grid-cols-4 gap-1">
              {[["diario","Día"],["semanal","Semana"],["mensual","Mes"],["anual","Año"]].map(([val,lbl]) => (
                <button key={val}
                  onClick={() => setParamReporte(p => ({ ...p, periodo:val, fecha_inicio:"", fecha_fin:"" }))}
                  className="py-1.5 rounded-lg text-[calc(10px+var(--fs-boost))] font-bold transition-all"
                  style={{
                    background: paramReporte.periodo===val && !paramReporte.fecha_inicio ? `${T.orange}20` : (isDark?"rgba(255,255,255,0.04)":T.surfaceAlt),
                    border: `1.5px solid ${paramReporte.periodo===val && !paramReporte.fecha_inicio ? T.orange : (isDark?"rgba(255,255,255,0.1)":T.border)}`,
                    color: paramReporte.periodo===val && !paramReporte.fecha_inicio ? T.orange : T.textMuted,
                  }}>{lbl}</button>
              ))}
            </div>
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-[calc(10px+var(--fs-boost))] font-bold uppercase tracking-wider" style={{ color:T.textMuted }}>Fecha inicio (opcional)</label>
            <input type="date" value={paramReporte.fecha_inicio}
              onChange={e => setParamReporte(p => ({ ...p, fecha_inicio: e.target.value }))}
              className="rounded-lg px-3 py-2 text-[calc(12px+var(--fs-boost))]"
              style={{ background:T.surfaceAlt, border:`1px solid ${T.border}`, color:T.text, outline:"none", colorScheme:isDark?"dark":"light" }}/>
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-[calc(10px+var(--fs-boost))] font-bold uppercase tracking-wider" style={{ color:T.textMuted }}>Fecha fin (opcional)</label>
            <input type="date" value={paramReporte.fecha_fin}
              onChange={e => setParamReporte(p => ({ ...p, fecha_fin: e.target.value }))}
              className="rounded-lg px-3 py-2 text-[calc(12px+var(--fs-boost))]"
              style={{ background:T.surfaceAlt, border:`1px solid ${T.border}`, color:T.text, outline:"none", colorScheme:isDark?"dark":"light" }}/>
          </div>
        </div>
      </Modal>
    )}
    </>
  );
}

/**
 * HistorialIncidencias.jsx
 *
 * Historial de tickets para el administrador: tabla filtrable y paginada,
 * exportación a Excel (exceljs) y reporte imprimible.
 *
 * Export default: HistorialIncidencias
 * Props: T, usuario.
 * Endpoints: GET /api/tickets, /api/tickets/reporte, /api/tickets/admins,
 *    /api/auth/departamentos|sucursales|empleados (catálogos de filtros).
 *
 * @module client/pages/Admin/HistorialIncidencias
 * @requires react
 * @requires lucide-react
 * @requires ../../components/ModalReporte.jsx
 * @requires ../../services/api-client.js
 * @requires ../print/PrintReportePage.tsx
 * @requires ../../hooks/use-auto-refresh.js
 * @requires ../../components/FiltrosToolbar.jsx
 * @requires ../../components/Card.jsx
 * @requires ../../components/Paginacion.jsx
 * @requires ../../utils/tipografia.js
 * @exports HistorialIncidencias (default)
 */
import { useState, useEffect, useCallback, useRef } from "react";
import { Star, Inbox, FileDown } from "lucide-react";
import ModalReporte from '../../components/ModalReporte.jsx';
import { apiFetch } from '../../services/api-client.js';
import { abrirReporteLista } from '../print/PrintReportePage.tsx';
import { useAutoRefresh } from '../../hooks/use-auto-refresh.js';
import FiltrosToolbar from '../../components/FiltrosToolbar.jsx';
import { useCardStyles } from '../../components/Card.jsx';
import Paginacion from '../../components/Paginacion.jsx';

import { FS } from '../../utils/tipografia.js';
import { fechaCorta } from '../../utils/fechas.js';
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
  const [tickets,      setTickets]      = useState([]);
  const [page,         setPage]         = useState(1);
  const [,             setPages]        = useState(1);
  const [limit,        setLimit]        = useState(25);
  const [totalCount,   setTotalCount]   = useState(0);
  const [optsCache,    setOptsCache]    = useState({ tecnicos:[], usuarios:[], areas:[], sucursales:[] });
  const [filtros,      setFiltros]      = useState({ busqueda:"", estatus:"Todos", prioridad:"Todos", tecnico:"Todos", usuario:"Todos", area:"Todos", sucursal:"Todos" });
  const [modalReporte, setModalReporte] = useState(false);
  const [admins,       setAdmins]       = useState([]);
  const [generando,    setGenerando]    = useState(false);
  const [cargando,     setCargando]     = useState(false);
  const [statsData,    setStatsData]    = useState({ lista:[] });
  const isDark = T.isDark;

  const filtrosRef = useRef(filtros);
  filtrosRef.current = filtros;

  const buildQs = (f) => {
    const qs = new URLSearchParams();
    if (f.busqueda)                             qs.set("q",         f.busqueda);
    if (f.estatus   && f.estatus   !== "Todos") qs.set("estatus",   f.estatus);
    if (f.prioridad && f.prioridad !== "Todos") qs.set("prioridad", f.prioridad);
    if (f.tecnico   && f.tecnico   !== "Todos") qs.set("tecnico",   f.tecnico);
    if (f.usuario   && f.usuario   !== "Todos") qs.set("usuario",   f.usuario);
    if (f.area      && f.area      !== "Todos") qs.set("area",      f.area);
    if (f.sucursal  && f.sucursal  !== "Todos") qs.set("sucursal",  f.sucursal);
    return qs;
  };

  const cargar = useCallback((f, p = 1, l = 25) => {
    setCargando(true);
    const qs = buildQs(f);
    qs.set("limit", l); qs.set("page", p);
    apiFetch(`/api/tickets?${qs}`)
      .then(r => r.json())
      .then(d => {
        const lista = Array.isArray(d) ? d : (Array.isArray(d?.data) ? d.data : []);
        setTickets(prev => JSON.stringify(prev) === JSON.stringify(lista) ? prev : lista);
        if (!Array.isArray(d) && typeof d.total === 'number') {
          setTotalCount(d.total);
          setPages(d.pages || Math.max(1, Math.ceil(d.total / l)));
        } else {
          setTotalCount(lista.length);
          setPages(1);
        }
      })
      .catch(() => {})
      .finally(() => setCargando(false));
  }, []);

  const cargarStats = useCallback((f) => {
    const qs = buildQs(f);
    qs.set("limit", 2000); qs.set("page", 1);
    apiFetch(`/api/tickets?${qs}`)
      .then(r => r.json())
      .then(d => {
        const lista = Array.isArray(d) ? d : (Array.isArray(d?.data) ? d.data : []);
        setStatsData({ lista });
      })
      .catch(() => {});
  }, []);

  const filtrosStr = JSON.stringify(filtros);
  useEffect(() => {
    cargar(filtros, page, limit);
    if (page === 1) cargarStats(filtros);
  }, [filtrosStr, page, limit]); // eslint-disable-line

  useEffect(() => {
    if (onRecargarRef) onRecargarRef.current = () => { cargar(filtrosRef.current, page, limit); cargarStats(filtrosRef.current); };
  }, [onRecargarRef, cargar, cargarStats, page, limit]);

  useAutoRefresh(() => { cargar(filtrosRef.current, page, limit); cargarStats(filtrosRef.current); }, 120000, [page, limit], { inmediato: false });

  useEffect(() => {
    apiFetch("/api/tickets/admins").then(r => r.json()).then(d => { if (Array.isArray(d)) setAdmins(d); }).catch(() => {});
  }, []);

  // Carga sin filtros una sola vez — para poblar los selects con catálogos
  // completos (todas las áreas y sucursales) y los nombres de los empleados,
  // no solo los derivados de los 2000 primeros tickets.
  useEffect(() => {
    const cargar = async () => {
      const leer = async (r) => {
        if (!r?.ok) return [];
        const d = await r.json().catch(() => null);
        return Array.isArray(d) ? d : Array.isArray(d?.data) ? d.data : [];
      };
      try {
        const [depsRes, sucsRes, empsRes, adminsRes, ticsRes] = await Promise.all([
          apiFetch("/api/auth/departamentos"),
          apiFetch("/api/auth/sucursales"),
          apiFetch("/api/auth/empleados"),
          apiFetch("/api/tickets/admins"),
          apiFetch("/api/tickets?limit=2000&page=1"),
        ]);
        const [areasCat, sucsCat, empleados, admins, lista] = await Promise.all([
          leer(depsRes), leer(sucsRes), leer(empsRes), leer(adminsRes), leer(ticsRes),
        ]);

        const uniq = arr =>
          Array.from(new Set(arr.filter(Boolean).map(s => String(s).replace(/\s+/g, " ").trim()))).sort();

        const nombres = empleados.map(emp =>
          [emp?.nombre, emp?.ap_paterno, emp?.ap_materno]
            .filter(Boolean)
            .join(" ")
            .replace(/\s+/g, " ")
            .trim()
        );

        setOptsCache({
          tecnicos:   uniq([...admins.map(a => a?.nombre_completo), ...lista.map(t => t.resuelto_por)]),
          usuarios:   uniq(nombres.length ? nombres : lista.map(t => t.nombre_empleado)),
          areas:      uniq(areasCat.length ? areasCat.map(a => a.nombre_departamento) : lista.map(t => t.nombre_departamento)),
          sucursales: uniq(sucsCat.length ? sucsCat.map(s => s.nombre_sucursal) : lista.map(t => t.nombre_sucursal)),
        });
      } catch {
        // Si algo falla se conservan las opciones ya cargadas.
      }
    };
    cargar();
  }, []);

  const sl        = statsData.lista;
  const total     = sl.length;
  const resueltos = sl.filter(t => t.estatus === "Resuelto").length;
  const activos   = sl.filter(t => t.estatus === "En proceso").length;
  const noRes     = sl.filter(t => t.estatus === "No Resuelto").length;
  const califs    = sl.filter(t => t.calificacion > 0);
  const pctSat    = califs.length > 0
    ? Math.round((califs.reduce((a,t) => a + t.calificacion, 0) / (califs.length * 5)) * 100) : 0;

  const toOpts = (arr) => [{value:"Todos",label:"Todos"}, ...arr.map(v => ({value:v, label:v}))];

  const camposFiltro = [
    { key:"busqueda",  label:"Búsqueda Rápida", type:"search",  placeholder:"Título o folio...", debounce:400 },
    { key:"estatus",   label:"Estatus",          type:"select",  opts:["Todos","Resuelto","En proceso","No Resuelto","Cancelado"] },
    { key:"prioridad", label:"Prioridad",         type:"select",  opts:["Todos","Urgente","Alta","Media","Baja"] },
    { key:"tecnico",   label:"Técnico",           type:"combo",   placeholder:"Escribe el nombre...", opts:toOpts(optsCache.tecnicos) },
    { key:"usuario",   label:"Usuario",           type:"combo",   placeholder:"Escribe el nombre...", opts:toOpts(optsCache.usuarios) },
    { key:"area",      label:"Puesto",            type:"select",  opts:toOpts(optsCache.areas) },
    { key:"sucursal",  label:"Sucursal",           type:"select",  opts:toOpts(optsCache.sucursales) },
  ];

  const limpiar = () => setFiltros({ busqueda:"", estatus:"Todos", prioridad:"Todos", tecnico:"Todos", usuario:"Todos", area:"Todos", sucursal:"Todos" }, () => setPage(1));

  const hayFiltros = filtros.busqueda || filtros.estatus!=="Todos" || filtros.prioridad!=="Todos"
    || filtros.tecnico!=="Todos" || filtros.usuario!=="Todos" || filtros.area!=="Todos" || filtros.sucursal!=="Todos";

  const fmt = d => fechaCorta(d);

  const generarReporte = async (params) => {
    const { fecha_inicio, fecha_fin } = params;
    if (!fecha_inicio || !fecha_fin || fecha_inicio > fecha_fin) return;
    setGenerando(true);
    let datos = [];
    try {
      const qs = new URLSearchParams({ fecha_inicio, fecha_fin });
      if (params.id_tecnico && params.id_tecnico !== "todos") qs.set("id_tecnico", params.id_tecnico);
      const r = await apiFetch(`/api/tickets/reporte?${qs}`);
      const d = await r.json();
      datos = Array.isArray(d) ? d : [];
    } catch (e) {
      console.error("[generarReporte]", e);
      datos = [];
    }
    setGenerando(false);
    setModalReporte(false);
    const fmtDate = d => fechaCorta(d);
    abrirReporteLista({ tipo: "incidencias", periodo: `${fmtDate(fecha_inicio)} – ${fmtDate(fecha_fin)}`, datos });
  };

  const { card, hdr } = useCardStyles(T);
  const satColor = pctSat>=75?"#16a34a":pctSat>=50?"#ca8a04":"#dc2626";

  return (
    <>
    <div className="flex flex-col h-full" style={{ background:T.bg, overflow:"hidden" }}>
        <div className="w-full px-1.5 pt-1.5 pb-4 flex flex-col gap-1.5 flex-1 min-h-0"
          style={{ overflowY:"auto", overflowX:"hidden", WebkitOverflowScrolling:"touch" }}>

        {/* -- ESTADÍSTICOS -- */}
        <div className="grid grid-cols-12 gap-1.5" style={{ flexShrink:0, minHeight:0 }}>

          {/* Satisfacción */}
          <div className="col-span-6 sm:col-span-6 lg:col-span-3 rounded-xl overflow-hidden relative" style={card}>
            <div className="absolute inset-0 opacity-[0.03] pointer-events-none"
              style={{ background:`radial-gradient(circle at 80% 20%, ${satColor}, transparent 60%)` }}/>
            <div className="h-0.5" style={{ background:`linear-gradient(90deg,${satColor},${satColor}33)` }}/>
            <div className="p-2 flex flex-col gap-1">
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
                      style={{ width:`${pctSat}%`, background:`linear-gradient(90deg,${satColor},${satColor}88)` }}/>
                  </div>
                  <div className="flex items-center gap-0.5">
                    {[1,2,3,4,5].map(i => {
                      const avg = califs.length>0?califs.reduce((a,t)=>a+t.calificacion,0)/califs.length:0;
                      return <Star key={i} size={9} fill={i<=Math.round(avg)?"#f59e0b":"none"}
                        style={{ color:i<=Math.round(avg)?"#f59e0b":T.textFaint }}/>;
                    })}
                    <span className="text-[calc(9px+var(--fs-boost))] ml-1 font-semibold" style={{ color:T.textFaint }}>{califs.length} calif.</span>
                  </div>
                </div>
              </div>
              <div className="pt-1 flex items-center justify-between" style={{ borderTop:`1px solid ${T.border}` }}>
                <span className="text-[calc(9px+var(--fs-boost))]" style={{ color:T.textFaint }}>Promedio</span>
                <span className="text-[calc(9px+var(--fs-boost))] font-black" style={{ color:satColor }}>
                  {califs.length>0?(califs.reduce((a,t)=>a+t.calificacion,0)/califs.length).toFixed(1):"-"} / 5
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
              <div key={label} className="rounded-lg p-1.5 flex flex-col gap-0.5 relative overflow-hidden" style={card}>
                <div className="absolute top-0 left-0 right-0 h-0.5" style={{ background:`linear-gradient(90deg,${color},${color}33)` }}/>
                <p className="text-[calc(9px+var(--fs-boost))] font-black uppercase tracking-wider leading-tight" style={{ color:T.textMuted }}>{label}</p>
                <span className="text-[calc(18px+var(--fs-boost))] font-black leading-none" style={{ color }}>{val}</span>
                <div className="h-1 rounded-full overflow-hidden" style={{ background:T.border }}>
                  <div className="h-full rounded-full transition-all duration-700"
                    style={{ width:`${total>0?Math.round(val/total*100):0}%`, background:color,
                      boxShadow:`0 0 4px ${color}44` }}/>
                </div>
                <span className="text-[calc(9px+var(--fs-boost))] font-semibold" style={{ color:subColor }}>{sub}</span>
              </div>
            ))}
          </div>

          {/* Tiempo de respuesta */}
          <div className="col-span-12 sm:col-span-6 lg:col-span-3 rounded-xl overflow-hidden relative" style={card}>

            <div className="absolute inset-0 opacity-[0.03] pointer-events-none"
              style={{ background:`radial-gradient(circle at 20% 80%, #3b82f6, transparent 60%)` }}/>
            <div className="h-0.5" style={{ background:"linear-gradient(90deg,#3b82f6,#3b82f633)" }}/>
            <div className="p-2 flex flex-col gap-1">
              <div className="flex items-center gap-1">
                <div className="w-1 h-2.5 rounded-full" style={{ background:"#3b82f6" }}/>
                <p className="text-[calc(9px+var(--fs-boost))] font-black uppercase tracking-widest" style={{ color:T.textMuted }}>Tiempo de Respuesta</p>
              </div>
              {(() => {
                const resueltosCon = sl.filter(t => t.estatus==="Resuelto" && t.fecha_subido && t.fecha_resuelto);
                const horas = resueltosCon.map(t => (new Date(t.fecha_resuelto)-new Date(t.fecha_subido))/36e5);
                const avg   = horas.length>0 ? horas.reduce((a,b)=>a+b,0)/horas.length : 0;
                const min   = horas.length>0 ? Math.min(...horas) : 0;
                const max   = horas.length>0 ? Math.max(...horas) : 0;
                const fmtH  = h => h<24 ? `${Math.round(h)}h` : `${Math.round(h/24)}d`;
                const slaOk = horas.filter(h=>h<=48).length;
                const slaPct= horas.length>0?Math.round(slaOk/horas.length*100):0;
                const slaColor = slaPct>=80?"#16a34a":slaPct>=50?"#ca8a04":"#dc2626";
                const vencidos = sl.filter(t => t.estatus==="En proceso" && t.fecha_subido && ((Date.now()-new Date(t.fecha_subido))/36e5)>48).length;
                return (
                  <>
                    <div className="flex items-end gap-1">
                      <span className="text-[calc(18px+var(--fs-boost))] font-black leading-none" style={{ color: avg>48?"#dc2626":"#3b82f6" }}>{fmtH(avg)}</span>
                      <span className="text-[calc(10px+var(--fs-boost))] font-semibold mb-0.5" style={{ color:T.textMuted }}>promedio</span>
                    </div>
                    {vencidos > 0 && (
                      <div className="flex items-center gap-1.5 px-2 py-1 rounded-lg"
                        style={{ background:isDark?"rgba(220,38,38,0.15)":"#fef2f2", border:"1px solid rgba(220,38,38,0.3)" }}>
                        <span className="w-1.5 h-1.5 rounded-full flex-shrink-0" style={{ background:"#dc2626" }}/>
                        <span className="text-[calc(9px+var(--fs-boost))] font-bold" style={{ color:"#dc2626" }}>{vencidos} ticket{vencidos!==1?"s":""} vencido{vencidos!==1?"s":""} (+48h)</span>
                      </div>
                    )}
                    <div className="grid grid-cols-2 gap-1">
                      <div className="rounded-lg p-1" style={{ background:isDark?"rgba(22,163,74,0.1)":"#f0fdf4", border:"1px solid rgba(22,163,74,0.2)" }}>
                        <p className="text-[calc(9px+var(--fs-boost))] font-black uppercase" style={{ color:"#16a34a" }}>Mín</p>
                        <p className="text-[calc(10px+var(--fs-boost))] font-black" style={{ color:"#16a34a" }}>{fmtH(min)}</p>
                      </div>
                      <div className="rounded-lg p-1" style={{ background:isDark?"rgba(220,38,38,0.1)":"#fef2f2", border:"1px solid rgba(220,38,38,0.2)" }}>
                        <p className="text-[calc(9px+var(--fs-boost))] font-black uppercase" style={{ color:"#dc2626" }}>Máx</p>
                        <p className="text-[calc(10px+var(--fs-boost))] font-black" style={{ color:"#dc2626" }}>{fmtH(max)}</p>
                      </div>
                    </div>
                    <div className="pt-1.5" style={{ borderTop:`1px solid ${T.border}` }}>
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-[calc(9px+var(--fs-boost))] font-black uppercase tracking-wider" style={{ color:T.textMuted }}>SLA {'<'}48h</span>
                        <span className="text-[calc(10px+var(--fs-boost))] font-black" style={{ color:slaColor }}>{slaPct}%</span>
                      </div>
                      <div className="h-2 rounded-full overflow-hidden" style={{ background:T.border }}>
                        <div className="h-full rounded-full transition-all duration-700"
                          style={{ width:`${slaPct}%`, background:`linear-gradient(90deg,${slaColor},${slaColor}88)`,
                            boxShadow:`0 0 4px ${slaColor}44` }}/>
                      </div>
                      <p className="text-[calc(9px+var(--fs-boost))] mt-1" style={{ color:T.textFaint }}>{slaOk} de {horas.length} resueltos dentro de 48h · límite SLA</p>
                    </div>
                  </>
                );
              })()}
            </div>
          </div>

          {/* Prioridad + Top Puestos */}
          <div className="col-span-12 sm:col-span-6 lg:col-span-3 rounded-xl overflow-hidden flex flex-col" style={card}>

            <div className="px-2 py-1 flex items-center gap-1" style={hdr}>
              <div className="w-1 h-2.5 rounded-full" style={{ background:T.orange }}/>
              <p className="text-[calc(9px+var(--fs-boost))] font-black uppercase tracking-widest" style={{ color:T.textMuted }}>Por Prioridad</p>
            </div>
            <div className="px-2 pt-1 pb-1 flex flex-col gap-0.5">
              {[{l:"Urgente",c:"#dc2626"},{l:"Alta",c:"#ea580c"},{l:"Media",c:"#ca8a04"},{l:"Baja",c:"#16a34a"}].map(({l,c}) => {
                const n = sl.filter(t=>t.prioridad===l).length;
                const pct = total>0?Math.round(n/total*100):0;
                return (
                  <div key={l} className="flex items-center gap-2">
                    <span className="w-1.5 h-1.5 rounded-full flex-shrink-0" style={{ background:c }}/>
                    <span className="text-[calc(9px+var(--fs-boost))] font-semibold w-12 flex-shrink-0" style={{ color:T.text }}>{l}</span>
                    <div className="flex-1 h-1.5 rounded-full overflow-hidden" style={{ background:isDark?"rgba(255,255,255,0.06)":`${c}15` }}>
                      <div className="h-full rounded-full transition-all duration-700"
                        style={{ width:`${pct>0?Math.max(pct,4):0}%`, background:c }}/>
                    </div>
                    <span className="text-[calc(9px+var(--fs-boost))] font-black w-4 text-right flex-shrink-0" style={{ color:c }}>{n}</span>
                  </div>
                );
              })}
            </div>
            <div className="mx-2" style={{ height:"1px", background:T.border }}/>
            <div className="px-2 py-1 flex items-center gap-1">
              <div className="w-1 h-2.5 rounded-full" style={{ background:T.orange }}/>
              <p className="text-[calc(9px+var(--fs-boost))] font-black uppercase tracking-widest" style={{ color:T.textMuted }}>Top Puestos</p>
            </div>
            <div className="px-2 pb-1 flex flex-col gap-0.5">
              {(() => {
                const conteo = {};
                // "Soporte Técnico" y "Auxiliar de Soporte Técnico" no cuentan:
                // ese equipo atiende, no solicita. (Mismo criterio que
                // DashboardShared y Ticket.getMetricas.)
                const DEPTOS_SOPORTE = ["Soporte Técnico", "Auxiliar de Soporte Técnico"];
                sl.forEach(t => { if (t.nombre_departamento && !DEPTOS_SOPORTE.includes(t.nombre_departamento)) conteo[t.nombre_departamento] = (conteo[t.nombre_departamento]||0)+1; });
                const top = Object.entries(conteo).sort((a,b)=>b[1]-a[1]).slice(0,3);
                const maxN = top[0]?.[1]||1;
                const rankColors = [T.orange,"#3b82f6","#8b5cf6"];
                return top.length===0
                  ? <p className="text-[calc(9px+var(--fs-boost))]" style={{ color:T.textFaint }}>Sin datos</p>
                  : top.map(([area,n],idx) => (
                    <div key={area} className="flex items-center gap-1.5">
                      <span className="text-[calc(9px+var(--fs-boost))] font-black w-3 flex-shrink-0 text-center" style={{ color:rankColors[idx] }}>#{idx+1}</span>
                      <span className="text-[calc(9px+var(--fs-boost))] font-semibold flex-1 truncate" style={{ color:T.text }}>{area}</span>
                      <div className="w-10 h-1.5 rounded-full overflow-hidden flex-shrink-0" style={{ background:T.border }}>
                        <div className="h-full rounded-full transition-all duration-700"
                          style={{ width:`${Math.round(n/maxN*100)}%`, background:rankColors[idx] }}/>
                      </div>
                      <span className="text-[calc(9px+var(--fs-boost))] font-black w-4 text-right flex-shrink-0" style={{ color:rankColors[idx] }}>{n}</span>
                    </div>
                  ));
              })()}
            </div>
          </div>

        </div>

        {/* -- FILTROS -- */}
        <div style={{ flexShrink:0 }}>
        <FiltrosToolbar
          campos={camposFiltro}
          valores={filtros}
          onChange={(key, val) => { setFiltros(prev => ({ ...prev, [key]: val })); setPage(1); }}
          onLimpiar={limpiar}
          loading={cargando}
          T={T}
        >
          <button onClick={() => setModalReporte(true)}
            style={{ display:"flex", alignItems:"center", gap:"4px", padding:"3px 8px", borderRadius:"4px",
              fontSize: FS.etiqueta, fontWeight:700, background:"#F47920", color:"#fff", border:"none", cursor:"pointer",
              whiteSpace:"nowrap", transition:"filter 0.15s" }}
            onMouseEnter={e => e.currentTarget.style.filter="brightness(1.08)"}
            onMouseLeave={e => e.currentTarget.style.filter="none"}>
            <FileDown size={10} strokeWidth={2.5}/> Generar Reporte
          </button>
        </FiltrosToolbar>
        </div>

          {/* -- TABLA -- */}
          <div className="rounded-xl overflow-hidden flex flex-col" style={{ ...card, flex:"1 1 0", minHeight:"320px" }}>
          <div className="flex items-center justify-between px-3 py-2 flex-shrink-0" style={hdr}>
            <div className="flex items-center gap-1.5">
              <div className="w-0.5 h-3.5 rounded-full" style={{ background:T.orange }} />
              <p className="text-[calc(11px+var(--fs-boost))] font-black uppercase tracking-widest" style={{ color:T.textMuted }}>Registros</p>
            </div>
            <div className="flex items-center gap-2">
              {cargando && (
                <svg className="animate-spin" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke={T.orange} strokeWidth="2.5"><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>
              )}
              <span className="text-[calc(10px+var(--fs-boost))] font-bold px-2 py-0.5 rounded-full"
                style={{ background:T.bg, color:T.textMuted, border:`1px solid ${T.border}` }}>
                {totalCount} resultado{totalCount!==1?"s":""}
              </span>
            </div>
          </div>

          <div className="overflow-y-auto overflow-x-auto" style={{ flex:"1 1 0", minHeight:0, WebkitOverflowScrolling:"touch" }}>
            {/* Vista tarjetas móvil (<640px) */}
            <div className="flex flex-col gap-2 p-2 sm:hidden">
              {tickets.length === 0
                ? <div className="flex flex-col items-center justify-center py-8 gap-2">
                    <Inbox size={20} style={{ color:T.textFaint }}/>
                    <p className="text-[calc(11px+var(--fs-boost))] font-bold" style={{ color:T.textMuted }}>
                      {hayFiltros?"Sin resultados":"No hay incidencias"}
                    </p>
                  </div>
                : tickets.map(t => {
                    const eBg    = t.estatus==="Resuelto"?(isDark?"rgba(22,163,74,0.15)":"#dcfce7"):t.estatus==="No Resuelto"?(isDark?"rgba(220,38,38,0.15)":"#fee2e2"):(isDark?"rgba(234,88,12,0.15)":"#ffedd5");
                    const eColor = t.estatus==="Resuelto"?"#16a34a":t.estatus==="No Resuelto"?"#dc2626":"#ea580c";
                    return (
                      <div key={t.id_ticket}
                        className="rounded-xl p-3 flex flex-col gap-2 active:scale-[0.98] transition-all cursor-pointer"
                        style={{ background:isDark?"rgba(255,255,255,0.04)":T.surfaceAlt, border:`1px solid ${T.border}` }}
                        onClick={() => onVerTicket(t)}>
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
                          <span className="text-[calc(10px+var(--fs-boost))]" style={{ color:T.textFaint }}>{t.nombre_empleado?.split(" ").slice(0,2).join(" ")||"-"}</span>
                        </div>
                        <div className="flex items-center justify-between pt-1" style={{ borderTop:`1px solid ${T.border}` }}>
                          <span className="text-[calc(9px+var(--fs-boost))]" style={{ color:T.textFaint }}>{fmt(t.fecha_subido)}</span>
                          {t.calificacion>0 && <Estrellas n={parseInt(t.calificacion)} isDark={isDark}/>}
                        </div>
                      </div>
                    );
                  })
              }
            </div>

            {/* Vista tabla tablet (640–1023px): columnas reducidas */}
            <div className="hidden sm:block lg:hidden">
              <table className="w-full border-separate border-spacing-0" style={{ minWidth:"560px" }}>
                <thead className="sticky top-0 z-10">
                  <tr style={{ background:isDark?"#1c2030":T.surfaceAlt }}>
                    {["Folio","Título / Prioridad","Estatus","Usuario","Fecha",""].map((col,i) => (
                      <th key={i} className="text-left px-2 py-1.5 text-[calc(9px+var(--fs-boost))] font-black uppercase tracking-widest whitespace-nowrap"
                        style={{ color:T.textMuted, borderBottom:`1px solid ${T.border}` }}>
                        {col}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {tickets.length === 0 ? (
                    <tr><td colSpan={6}>
                      <div className="flex flex-col items-center justify-center py-10 gap-2">
                        <Inbox size={20} style={{ color:T.textFaint }}/>
                        <p className="text-[calc(11px+var(--fs-boost))] font-bold" style={{ color:T.textMuted }}>
                          {hayFiltros?"Sin resultados":"No hay incidencias registradas"}
                        </p>
                      </div>
                    </td></tr>
                  ) : tickets.map((t,i) => {
                    const bgRow  = i%2===0?(isDark?"#141720":T.surface):(isDark?"#1c2030":T.surfaceAlt);
                    const esCrit = t.prioridad==="Urgente"||t.prioridad==="Alta";
                    const eBg    = t.estatus==="Resuelto"?(isDark?"rgba(22,163,74,0.15)":"#dcfce7"):t.estatus==="No Resuelto"?(isDark?"rgba(220,38,38,0.15)":"#fee2e2"):(isDark?"rgba(234,88,12,0.15)":"#ffedd5");
                    const eColor = t.estatus==="Resuelto"?"#16a34a":t.estatus==="No Resuelto"?"#dc2626":"#ea580c";
                    return (
                      <tr key={t.id_ticket}
                        style={{ background:bgRow, borderBottom:`1px solid ${T.border}` }}
                        onMouseEnter={e => e.currentTarget.style.background=isDark?"rgba(244,121,32,0.05)":"rgba(244,121,32,0.03)"}
                        onMouseLeave={e => e.currentTarget.style.background=bgRow}>
                        <td className="px-2 py-1.5">
                          <span className="font-mono text-[calc(9px+var(--fs-boost))] font-black" style={{ color:T.orange }}>{t.folio_ticket}</span>
                        </td>
                        <td className="px-2 py-1.5" style={{ maxWidth:"160px" }}>
                          <span className="block truncate text-[calc(10px+var(--fs-boost))] font-semibold" style={{ color:esCrit?PCOLOR[t.prioridad]:T.text }}>{t.titulo}</span>
                          <span className="flex items-center gap-1 mt-0.5">
                            <span className="w-1.5 h-1.5 rounded-full" style={{ background:PCOLOR[t.prioridad]||"#94a3b8" }}/>
                            <span className="text-[calc(9px+var(--fs-boost))] font-bold" style={{ color:PCOLOR[t.prioridad]||T.textMuted }}>{t.prioridad}</span>
                          </span>
                        </td>
                        <td className="px-2 py-1.5">
                          <span className="px-1.5 py-0.5 rounded-full text-[calc(9px+var(--fs-boost))] font-bold whitespace-nowrap" style={{ background:eBg, color:eColor }}>{t.estatus}</span>
                        </td>
                        <td className="px-2 py-1.5">
                          <span className="block text-[calc(10px+var(--fs-boost))] font-semibold truncate" style={{ color:T.text, maxWidth:"110px" }}>{t.nombre_empleado||"-"}</span>
                          <span className="block text-[calc(9px+var(--fs-boost))] truncate" style={{ color:T.textMuted, maxWidth:"110px" }}>{t.nombre_departamento||"-"}</span>
                        </td>
                        <td className="px-2 py-1.5 text-[calc(9px+var(--fs-boost))] whitespace-nowrap" style={{ color:T.textMuted }}>{fmt(t.fecha_subido)}</td>
                        <td className="px-2 py-1.5">
                          <button onClick={() => onVerTicket(t)}
                            className="flex items-center gap-1 px-2 py-0.5 rounded-lg text-[calc(9px+var(--fs-boost))] font-bold transition-all hover:brightness-110 active:scale-95"
                            style={{ background:"rgba(244,121,32,0.08)", color:T.orange, border:"1px solid rgba(244,121,32,0.2)" }}>
                            Ver
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Vista tabla desktop (≥1024px): todas las columnas */}
            <div className="hidden lg:block">
            <table className="w-full border-separate border-spacing-0" style={{ minWidth:"960px" }}>
              <thead className="sticky top-0 z-10">
                <tr style={{ background:isDark?"#1c2030":T.surfaceAlt }}>
                  {["Folio","Título","Estatus","Usuario / Área","Técnico","Inicio","Cierre","Satisfacción",""].map((col,i) => (
                    <th key={i} className="text-left px-2 py-1.5 text-[calc(9px+var(--fs-boost))] font-black uppercase tracking-widest whitespace-nowrap"
                      style={{ color:T.textMuted, borderBottom:`1px solid ${T.border}` }}>
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {tickets.length === 0 ? (
                  <tr><td colSpan={9}>
                    <div className="flex flex-col items-center justify-center py-12 gap-2">
                      <Inbox size={22} style={{ color:T.textFaint }} />
                      <p className="text-[calc(11px+var(--fs-boost))] font-bold" style={{ color:T.textMuted }}>
                        {hayFiltros?"Sin resultados":"No hay incidencias registradas"}
                      </p>
                    </div>
                  </td></tr>
                ) : tickets.map((t,i) => {
                  const bgRow = i%2===0?(isDark?"#141720":T.surface):(isDark?"#1c2030":T.surfaceAlt);
                  const esCrit = t.prioridad==="Urgente"||t.prioridad==="Alta";
                  const calNum = t.calificacion?parseInt(t.calificacion):0;
                  const eBg    = t.estatus==="Resuelto"?(isDark?"rgba(22,163,74,0.15)":"#dcfce7"):t.estatus==="No Resuelto"?(isDark?"rgba(220,38,38,0.15)":"#fee2e2"):(isDark?"rgba(234,88,12,0.15)":"#ffedd5");
                  const eColor = t.estatus==="Resuelto"?"#16a34a":t.estatus==="No Resuelto"?"#dc2626":"#ea580c";
                  return (
                    <tr key={t.id_ticket}
                      style={{ background:bgRow, borderBottom:`1px solid ${T.border}` }}
                      onMouseEnter={e => e.currentTarget.style.background=isDark?"rgba(244,121,32,0.05)":"rgba(244,121,32,0.03)"}
                      onMouseLeave={e => e.currentTarget.style.background=bgRow}>

                      <td className="px-2 py-1.5">
                        <span className="font-mono text-[calc(9px+var(--fs-boost))] font-black" style={{ color:T.orange }}>{t.folio_ticket}</span>
                      </td>

                      <td className="px-2 py-1.5" style={{ maxWidth:"200px" }}>
                        <span className="block truncate text-[calc(10px+var(--fs-boost))] font-semibold"
                          style={{ color:esCrit?PCOLOR[t.prioridad]:T.text }}>{t.titulo}</span>
                        <span className="flex items-center gap-1 mt-0.5">
                          <span className="w-1.5 h-1.5 rounded-full" style={{ background:PCOLOR[t.prioridad]||"#94a3b8" }} />
                          <span className="text-[calc(9px+var(--fs-boost))] font-bold" style={{ color:PCOLOR[t.prioridad]||T.textMuted }}>{t.prioridad}</span>
                        </span>
                      </td>

                      <td className="px-2 py-1.5">
                        <span className="px-1.5 py-0.5 rounded-full text-[calc(9px+var(--fs-boost))] font-bold whitespace-nowrap"
                          style={{ background:eBg, color:eColor }}>{t.estatus}</span>
                      </td>

                      <td className="px-2 py-1.5">
                        <span className="block text-[calc(10px+var(--fs-boost))] font-semibold" style={{ color:T.text }}>{t.nombre_empleado||"-"}</span>
                        <span className="block text-[calc(9px+var(--fs-boost))]" style={{ color:T.textMuted }}>{t.nombre_departamento||"-"}</span>
                      </td>

                      <td className="px-2 py-1.5 text-[calc(10px+var(--fs-boost))]" style={{ color:t.resuelto_por?T.text:T.textFaint }}>
                        {t.resuelto_por?(t.resuelto_por_np||t.resuelto_por.split(" ").filter(Boolean).slice(0,2).join(" ")):"-"}
                      </td>

                      <td className="px-2 py-1.5 text-[calc(9px+var(--fs-boost))] whitespace-nowrap" style={{ color:T.textMuted }}>{fmt(t.fecha_subido)}</td>

                      <td className="px-2 py-1.5 text-[calc(9px+var(--fs-boost))] whitespace-nowrap"
                        style={{ color:t.fecha_resuelto?"#16a34a":T.textFaint }}>{fmt(t.fecha_resuelto)}</td>

                      <td className="px-2 py-1.5">
                        {calNum>0
                          ? <Estrellas n={calNum} isDark={isDark}/>
                          : <span className="text-[calc(9px+var(--fs-boost))]" style={{ color:T.textFaint }}>-</span>}
                      </td>

                      <td className="px-2 py-1.5">
                        <button
                          onClick={() => onVerTicket(t)}
                          className="flex items-center gap-1 px-2 py-0.5 rounded-lg text-[calc(9px+var(--fs-boost))] font-bold transition-all hover:brightness-110 active:scale-95"
                          style={{ background:"rgba(244,121,32,0.08)", color:T.orange, border:"1px solid rgba(244,121,32,0.2)" }}>
                          Ver
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          </div>
          {/* Paginación — componente compartido (misma barra que Historial de Insumos) */}
          <Paginacion
            page={page}
            onPageChange={setPage}
            total={totalCount}
            pageSize={limit}
            onPageSizeChange={setLimit}
            T={T}
            cargando={cargando}
          />
        </div>{/* fin tabla */}

        </div>
    </div>

    {modalReporte && (
      <ModalReporte
        T={T}
        admins={admins}
        generando={generando}
        onClose={() => setModalReporte(false)}
        onGenerar={generarReporte}
      />
    )}
    </>
  );
}

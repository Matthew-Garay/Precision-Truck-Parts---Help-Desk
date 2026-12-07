/**
 * HistorialInsumos.jsx
 *
 * Historial de insumos del administrador: mezcla solicitudes (folio SOL-) y
 * salidas internas (folio SAL-) en una sola tabla con filtros, métricas,
 * exportación a Excel y reporte imprimible.
 *
 * Export default: HistorialInsumos
 * Props: T.
 * Endpoints: GET /api/solicitudes, /api/solicitudes/metricas,
 *    /api/solicitudes/reporte y /api/solicitudes/movimientos?tipo=Salida (vía
 *    services/salidas-historial.js).
 *
 * @module client/pages/Admin/HistorialInsumos
 * @requires react
 * @requires lucide-react
 * @requires ../../services/api-client.js
 * @requires ../print/PrintReportePage.tsx
 * @requires ../../hooks/use-auto-refresh.js
 * @requires ../../components/FiltrosToolbar.jsx
 * @requires ../../components/Paginacion.jsx
 * @requires ../../components/Card.jsx
 * @requires ../Usuario/VistaSolicitud.jsx
 * @requires ../../components/ModalReporte.jsx
 * @requires ../../services/salidas-historial.js
 * @requires ../../utils/tipografia.js
 * @exports HistorialInsumos (default)
 */
import { useState, useEffect, useCallback, useRef } from "react";
import { Inbox, FileDown, BarChart3, Ban } from "lucide-react";
import { apiFetch } from '../../services/api-client.js';
import { abrirReporteLista } from '../print/PrintReportePage.tsx';
import { useAutoRefresh } from '../../hooks/use-auto-refresh.js';
import FiltrosToolbar from '../../components/FiltrosToolbar.jsx';
import Paginacion from '../../components/Paginacion.jsx';
import { useCardStyles } from '../../components/Card.jsx';
import VistaSolicitud from '../Usuario/VistaSolicitud.jsx';
import ModalReporte from '../../components/ModalReporte.jsx';
import Modal from '../../components/Modal.jsx';
import ModalConsumo from '../../components/Inventario/ModalConsumo.jsx';
import ModalCorregirFechaSalida from '../../components/Inventario/ModalCorregirFechaSalida.jsx';
import { useToast } from '../../components/Feedback.jsx';
import {
  agruparSalidas, coincideFiltrosSalida, abrirHojaSalida,
  traerSalidasManualesAdmin, traerSolicitudesAdmin,
} from '../../services/salidas-historial.js';

import { FS } from '../../utils/tipografia.js';
import { fechaCorta } from '../../utils/fechas.js';
const PCOLOR = { Urgente: "#dc2626", Alta: "#ea580c", Media: "#ca8a04", Baja: "#16a34a" };
const ESTATUS_COLOR = { Resuelto: "#16a34a", Pendiente: "#3b82f6", "En proceso": "#d97706", Aceptado: "#16a34a", Rechazado: "#dc2626", Cancelado: "#64748b", Entregado: "#0d9488", Anulada: "#64748b" };
const ESTATUS_BG    = { Resuelto: "rgba(22,163,74,0.13)", Pendiente: "rgba(59,130,246,0.13)", "En proceso": "rgba(217,119,6,0.13)", Aceptado: "rgba(22,163,74,0.13)", Rechazado: "rgba(220,38,38,0.13)", Cancelado: "rgba(100,116,139,0.13)", Entregado: "rgba(13,148,136,0.13)", Anulada: "rgba(100,116,139,0.15)" };

const fmt = d => fechaCorta(d);

// Salidas que tomó el propio personal de Soporte Técnico para trabajar.
const SOPORTE_COLOR = "#7c3aed";
const BadgeSoporte = () => (
  <span className="ml-1 px-1.5 py-px rounded-full text-[calc(8px+var(--fs-boost))] font-black uppercase align-middle"
    style={{ background: "rgba(124,58,237,0.13)", color: SOPORTE_COLOR }}>Soporte</span>
);

const LIMIT = 25;
const FILTROS_INIT = { busqueda: "", estatus: "Todos", prioridad: "Todos", area: "Todos", usuario: "Todos", sucursal: "Todos", origen: "Todos" };

export default function HistorialInsumos({ T, versionInventario = 0 }) {
  const isDark = T.isDark;
  const { card, hdr } = useCardStyles(T);

  const [solicitudes,  setSolicitudes]  = useState([]);
  const [page,         setPage]         = useState(1);
  const [,             setPages]        = useState(1);
  const [limit,        setLimit]        = useState(LIMIT);
  const [totalCount,   setTotalCount]   = useState(0);
  const [optsCache,    setOptsCache]    = useState({ usuarios: [], areas: [], sucursales: [] });
  const [filtros,      setFiltros]      = useState(FILTROS_INIT);
  const [modalReporte, setModalReporte] = useState(false);
  const [generando,    setGenerando]    = useState(false);
  const [cargando,     setCargando]     = useState(false);
  const [solicitudVer, setSolicitudVer] = useState(null);
  const [topAreas,     setTopAreas]     = useState([]);
  const [verConsumo,   setVerConsumo]   = useState(false);
  // Anulación de salida interna
  const [salidaAnular, setSalidaAnular] = useState(null);
  const [motivoAnul,   setMotivoAnul]   = useState("");
  const [anulando,     setAnulando]     = useState(false);
  // Corrección de fecha de una salida (queda en su historial)
  const [salidaFecha,  setSalidaFecha]  = useState(null);
  const toast = useToast();

  const [metricas,     setMetricas]     = useState({ total: 0, pendientes: 0, resueltos: 0, rechazados: 0 });

  const filtrosRef = useRef(filtros);
  filtrosRef.current = filtros;

  const cargarMetricas = useCallback(() => {
    apiFetch("/api/solicitudes/metricas")
      .then(r => r.json())
      .then(d => { if (d?.total !== undefined) setMetricas(d); })
      .catch(() => {});
  }, []);

  const buildQs = (f) => {
    const qs = new URLSearchParams();
    if (f.busqueda)                             qs.set("busqueda", f.busqueda);
    if (f.estatus   && f.estatus   !== "Todos") qs.set("estatus",  f.estatus);
    if (f.prioridad && f.prioridad !== "Todos") qs.set("prioridad",f.prioridad);
    if (f.usuario   && f.usuario   !== "Todos") qs.set("empleado", f.usuario);
    if (f.area      && f.area      !== "Todos") qs.set("area",     f.area);
    if (f.sucursal  && f.sucursal  !== "Todos") qs.set("sucursal", f.sucursal);
    return qs;
  };

  // La lista mezcla solicitudes (SOL-) y salidas manuales (SAL-): el backend
  // pagina cada fuente por separado, así que se traen completas y se paginan
  // en cliente para poder ordenarlas juntas por fecha.
  const cargar = useCallback((f, p = 1, l = LIMIT) => {
    setCargando(true);
    const qs = buildQs(f);
    qs.set("limit", "2000"); qs.set("page", "1");
    Promise.all([
      traerSolicitudesAdmin(qs.toString()).catch(() => []),
      traerSalidasManualesAdmin().catch(() => []),
    ])
      .then(([sols, movs]) => {
        const salidas = agruparSalidas(movs).filter(g => coincideFiltrosSalida(g, f));
        // Origen: "interno" = salidas internas (SAL-, uso interno registrado
        // por Soporte), "sistema" = solicitudes del flujo (SOL-).
        let combo = [...sols, ...salidas].sort((a, b) => new Date(b.fecha || 0) - new Date(a.fecha || 0));
        if (f.origen === "interno") combo = combo.filter(x => x.es_salida);
        else if (f.origen === "sistema") combo = combo.filter(x => !x.es_salida);
        else if (f.origen === "soporte") combo = combo.filter(x => x.es_soporte);
        // Top Puestos sobre TODOS los registros filtrados (no solo la página).
        // Las salidas internas aportan el puesto de su solicitante.
        // Soporte Técnico no es un puesto de la ranking (igual que en Incidencias).
        const DEPTOS_SOPORTE = ["Soporte Técnico", "Auxiliar de Soporte Técnico"];
        const conteo = {};
        for (const s of combo) {
          const a = s.es_salida ? s.puesto : s.nombre_departamento;
          if (!a || a === "Salida manual" || a.startsWith("Registró:") || DEPTOS_SOPORTE.includes(a)) continue;
          conteo[a] = (conteo[a] || 0) + 1;
        }
        setTopAreas(Object.entries(conteo).sort((a, b) => b[1] - a[1]).slice(0, 3));
        const total = combo.length;
        const ini = (p - 1) * l;
        setSolicitudes(combo.slice(ini, ini + l));
        setTotalCount(total);
        setPages(Math.max(1, Math.ceil(total / l)));
      })
      .catch(() => {})
      .finally(() => setCargando(false));
  }, []);

  const filtrosStr = JSON.stringify(filtros);
  useEffect(() => { cargar(filtros, page, limit); cargarMetricas(); }, [filtrosStr, page, limit]); // eslint-disable-line

  useAutoRefresh(() => { cargar(filtrosRef.current, page, limit); cargarMetricas(); }, 120000, [page, limit], { inmediato: false });

  // Aviso en vivo (salida, salida interna, anulación, solicitud aceptada o
  // negada): la lista y los totales se actualizan sin esperar 2 minutos.
  useEffect(() => {
    if (!versionInventario) return;
    cargar(filtrosRef.current, page, limit); cargarMetricas();
  }, [versionInventario]); // eslint-disable-line

  // Opciones para selects — una sola vez (catálogos completos, no solo los 2000
  // primeros registros, para que el filtro cargue todas las sucursales y áreas).
  useEffect(() => {
    const cargar = async () => {
      const leer = async (r) => {
        if (!r?.ok) return [];
        const d = await r.json().catch(() => null);
        return Array.isArray(d) ? d : Array.isArray(d?.data) ? d.data : [];
      };
      try {
        const [depsRes, sucsRes, empsRes] = await Promise.all([
          apiFetch("/api/auth/departamentos"),
          apiFetch("/api/auth/sucursales"),
          apiFetch("/api/auth/empleados"),
        ]);
        const [areasCat, sucsCat, empleados] = await Promise.all([
          leer(depsRes), leer(sucsRes), leer(empsRes),
        ]);

        const uniq = arr =>
          [...new Set(arr.filter(Boolean).map(s => String(s).replace(/\s+/g, " ").trim()))].sort();

        const nombres = empleados.map(emp =>
          [emp?.nombre, emp?.ap_paterno, emp?.ap_materno]
            .filter(Boolean)
            .join(" ")
            .replace(/\s+/g, " ")
            .trim()
        );

        // Respaldo: si algún catálogo no responde, se deriva de las solicitudes.
        let lista = [];
        if (!nombres.length || !areasCat.length || !sucsCat.length) {
          lista = await leer(await apiFetch("/api/solicitudes?limit=2000&page=1"));
        }

        setOptsCache({
          usuarios:   uniq(nombres.length ? nombres : lista.map(s => s.nombre_empleado)),
          areas:      uniq(areasCat.length ? areasCat.map(a => a.nombre_departamento) : lista.map(s => s.nombre_departamento)),
          sucursales: uniq(sucsCat.length ? sucsCat.map(s => s.nombre_sucursal) : lista.map(s => s.nombre_sucursal)),
        });
      } catch {
        // Si falla una de las cargas, se deja el estado anterior.
      }
    };
    cargar();
  }, []);

  const limpiar = () => setFiltros(FILTROS_INIT, () => setPage(1));
  const hayFiltros = filtros.busqueda || filtros.estatus !== "Todos" || filtros.prioridad !== "Todos"
    || filtros.usuario !== "Todos" || filtros.area !== "Todos" || filtros.sucursal !== "Todos" || filtros.origen !== "Todos";

  const toOpts = arr => [{ value: "Todos", label: "Todos" }, ...arr.map(v => ({ value: v, label: v }))];

  const camposFiltro = [
    { key: "busqueda",  label: "Búsqueda Rápida", type: "search",  placeholder: "Folio o empleado...", debounce: 400 },
    { key: "estatus",   label: "Estatus",          type: "select",  opts: ["Todos", "En proceso", "Aceptado", "Rechazado", "Cancelado", "Entregado", "Anulada"] },
    { key: "prioridad", label: "Prioridad",         type: "select",  opts: ["Todos", "Urgente", "Alta", "Media", "Baja"] },
    { key: "usuario",   label: "Usuario",           type: "combo",   placeholder: "Escribe el nombre...", opts: toOpts(optsCache.usuarios) },
    { key: "area",      label: "Puesto",            type: "select",  opts: toOpts(optsCache.areas) },
    { key: "sucursal",  label: "Sucursal",          type: "select",  opts: toOpts(optsCache.sucursales) },
    { key: "origen",    label: "Origen",            type: "select",  opts: [{ value: "Todos", label: "Todos" }, { value: "interno", label: "Salidas internas" }, { value: "sistema", label: "Salidas de sistema" }, { value: "soporte", label: "Uso de Soporte" }] },
  ];

  const generarReporte = async (params) => {
    const { fecha_inicio, fecha_fin } = params;
    if (!fecha_inicio || !fecha_fin || fecha_inicio > fecha_fin) return;
    setGenerando(true);
    let datos = [];
    try {
      const qs = new URLSearchParams({ fecha_inicio, fecha_fin });
      const r  = await apiFetch(`/api/solicitudes/reporte?${qs}`);
      datos    = await r.json();
      if (!Array.isArray(datos)) datos = [];
    } catch (e) { console.error("[generarReporte insumos]", e); datos = []; }

    // Mezclar las SALIDAS MANUALES (SAL-) del mismo período: la API de reporte
    // solo cubre solicitudes (SOL-), así que las salidas se traen y se mapean
    // al mismo formato de renglón para que salgan juntas en la hoja.
    try {
      // Igual que la tabla: agrupar los movimientos crudos por folio (SAL-…)
      // para obtener .folio / .rows / .entrega / .destino y armar bien la fila.
      const salidas = agruparSalidas(await traerSalidasManualesAdmin());
      const enRango = salidas.filter(s => {
        const f = String(s.fecha ?? "").slice(0, 10);
        return f >= fecha_inicio && f <= fecha_fin;
      });
      const salidasRows = enRango.map(s => {
        const rows = s.rows || [];
        const [origen, destino] = String(s.destino || "").split(" → ");
        return {
          folio_solicitud: s.folio,
          fecha: s.fecha,
          estatus: "Entregado",
          prioridad: s.prioridad && s.prioridad !== "—" ? s.prioridad : "Media",
          nombre_empleado: s.entrega || s.nombre_empleado || "",
          // Las salidas manuales no tienen área: se deja vacío para que
          // no contamine el ranking "Top Puestos" ni reportes.
          nombre_departamento: "",
          direccion: s.direccion || "",
          nombre_sucursal: s.nombre_sucursal || destino || s.destino || "",
          nombre_sucursal_origen: origen || null,
          nombre_sucursal_destino: destino || null,
          total_insumos: rows.length,
          total_piezas: rows.reduce((a, r) => a + (Number(r.cantidad) || 0), 0),
          detalle_insumos: rows.map(r => `${r.nombre_insumo || ""} x${r.cantidad ?? 0}`).join(", "),
          items_detalle: rows.map(r => `${r.nombre_insumo || ""}|${r.cantidad ?? 0}|1|${r.imagen_url || ""}`).join(";;"),
          es_salida: true,
        };
      });
      datos = datos.concat(salidasRows).sort((a, b) => new Date(b.fecha) - new Date(a.fecha));
    } catch (e) { console.error("[generarReporte salidas]", e); }

    setGenerando(false);
    setModalReporte(false);
    const fmtDate = d => fechaCorta(d);
    abrirReporteLista({ tipo: "insumos", periodo: `${fmtDate(fecha_inicio)} – ${fmtDate(fecha_fin)}`, datos });
  };

  const totalKpi = Number(metricas.total ?? 0);

  if (solicitudVer) return (
    <VistaSolicitud T={T} id_solicitud={solicitudVer.id_solicitud} esAdmin onBack={() => setSolicitudVer(null)} />
  );

  return (
    <>
    <div className="flex flex-col h-full" style={{ background: T.bg, overflow: "hidden" }}>
      <div className="w-full px-1.5 pt-1.5 pb-4 flex flex-col gap-1.5 flex-1 min-h-0"
        style={{ overflowY: "auto", overflowX: "hidden", WebkitOverflowScrolling: "touch" }}>

        {/* ── MÉTRICAS ── */}
        <div className="grid grid-cols-12 gap-1.5" style={{ flexShrink: 0 }}>

          {/* Distribución por estatus */}
          <div className="col-span-6 sm:col-span-6 lg:col-span-3 rounded-xl overflow-hidden relative" style={card}>
            <div className="absolute inset-0 opacity-[0.03] pointer-events-none"
              style={{ background: `radial-gradient(circle at 80% 20%, ${T.orange}, transparent 60%)` }} />
            <div className="h-0.5" style={{ background: `linear-gradient(90deg,${T.orange},${T.orange}33)` }} />
            <div className="p-2 flex flex-col gap-1">
              <div className="flex items-center gap-1">
                <div className="w-1 h-2.5 rounded-full" style={{ background: T.orange }} />
                <p className="text-[calc(9px+var(--fs-boost))] font-black uppercase tracking-widest" style={{ color: T.textMuted }}>Distribución</p>
              </div>
              <div className="flex items-end gap-2">
                <span className="text-[calc(18px+var(--fs-boost))] font-black leading-none" style={{ color: T.orange }}>{totalKpi}</span>
                <span className="text-[calc(10px+var(--fs-boost))] font-semibold mb-0.5" style={{ color: T.textMuted }}>registros totales</span>
              </div>
              <p className="text-[calc(9px+var(--fs-boost))]" style={{ color: T.textFaint }}>
                {Number(metricas.total_solicitudes ?? 0)} solicitudes · {Number(metricas.salidas_internas ?? 0)} salidas internas
              </p>
              <div className="flex flex-col gap-0.5 pt-1">
                {[
                  { label: "Resueltos",  val: Number(metricas.resueltos  ?? 0), color: "#16a34a" },
                  { label: "Pendientes", val: Number(metricas.pendientes  ?? 0), color: "#3b82f6" },
                  { label: "Rechazados", val: Number(metricas.rechazados  ?? 0), color: "#dc2626" },
                ].map(({ label, val, color }) => {
                  const pct = totalKpi > 0 ? Math.round(val / totalKpi * 100) : 0;
                  return (
                    <div key={label} className="flex items-center gap-2">
                      <span className="w-1.5 h-1.5 rounded-full flex-shrink-0" style={{ background: color }} />
                      <span className="text-[calc(9px+var(--fs-boost))] font-semibold w-20 flex-shrink-0" style={{ color: T.text }}>{label}</span>
                      <div className="flex-1 h-1.5 rounded-full overflow-hidden" style={{ background: isDark ? "rgba(255,255,255,0.06)" : `${color}15` }}>
                        <div className="h-full rounded-full transition-all duration-700"
                          style={{ width: `${pct > 0 ? Math.max(pct, 4) : 0}%`, background: color }} />
                      </div>
                      <span className="text-[calc(9px+var(--fs-boost))] font-black w-4 text-right flex-shrink-0" style={{ color }}>{val}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* KPIs numéricos */}
          <div className="col-span-6 sm:col-span-6 lg:col-span-3 grid grid-cols-2 gap-1.5">
            {[
              { label: "Total",      val: totalKpi,                         color: T.orange,  sub: `${Number(metricas.pendientes ?? 0)} pendientes`,    subColor: "#3b82f6" },
              { label: "Pendientes", val: Number(metricas.pendientes ?? 0), color: "#3b82f6", sub: `${totalKpi > 0 ? Math.round(Number(metricas.pendientes ?? 0) / totalKpi * 100) : 0}% del total`, subColor: T.textFaint },
              { label: "Resueltos",  val: Number(metricas.resueltos  ?? 0), color: "#16a34a", sub: `${totalKpi > 0 ? Math.round(Number(metricas.resueltos  ?? 0) / totalKpi * 100) : 0}% tasa`,      subColor: "#16a34a" },
              { label: "Rechazados", val: Number(metricas.rechazados ?? 0), color: "#dc2626", sub: `${totalKpi > 0 ? Math.round(Number(metricas.rechazados ?? 0) / totalKpi * 100) : 0}% del total`, subColor: "#dc2626" },
            ].map(({ label, val, color, sub, subColor }) => (
              <div key={label} className="rounded-lg p-1.5 flex flex-col gap-0.5 relative overflow-hidden" style={card}>
                <div className="absolute top-0 left-0 right-0 h-0.5" style={{ background: `linear-gradient(90deg,${color},${color}33)` }} />
                <p className="text-[calc(9px+var(--fs-boost))] font-black uppercase tracking-wider leading-tight" style={{ color: T.textMuted }}>{label}</p>
                <span className="text-[calc(18px+var(--fs-boost))] font-black leading-none" style={{ color }}>{val}</span>
                <div className="h-1 rounded-full overflow-hidden" style={{ background: T.border }}>
                  <div className="h-full rounded-full transition-all duration-700"
                    style={{ width: `${totalKpi > 0 ? Math.round(val / totalKpi * 100) : 0}%`, background: color, boxShadow: `0 0 4px ${color}44` }} />
                </div>
                <span className="text-[calc(9px+var(--fs-boost))] font-semibold" style={{ color: subColor }}>{sub}</span>
              </div>
            ))}
          </div>

          {/* Tasa de resolución */}
          <div className="col-span-12 sm:col-span-6 lg:col-span-3 rounded-xl overflow-hidden relative" style={card}>
            <div className="absolute inset-0 opacity-[0.03] pointer-events-none"
              style={{ background: `radial-gradient(circle at 20% 80%, #16a34a, transparent 60%)` }} />
            <div className="h-0.5" style={{ background: "linear-gradient(90deg,#16a34a,#16a34a33)" }} />
            <div className="p-2 flex flex-col gap-1">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1">
                  <div className="w-1 h-2.5 rounded-full" style={{ background: "#16a34a" }} />
                  <p className="text-[calc(9px+var(--fs-boost))] font-black uppercase tracking-widest" style={{ color: T.textMuted }}>Resolución</p>
                </div>
                {(() => {
                  const resueltos = Number(metricas.resueltos ?? 0);
                  const cerrados  = resueltos + Number(metricas.rechazados ?? 0);
                  const pct   = cerrados > 0 ? Math.round(resueltos / cerrados * 100) : 0;
                  const label = pct >= 75 ? "Excelente" : pct >= 50 ? "Regular" : "Bajo";
                  const color = pct >= 75 ? "#16a34a" : pct >= 50 ? "#ca8a04" : "#dc2626";
                  return (
                    <span className="text-[calc(10px+var(--fs-boost))] font-bold px-2 py-0.5 rounded-full"
                      style={{ background: `${color}15`, color, border: `1px solid ${color}30` }}>
                      {label}
                    </span>
                  );
                })()}
              </div>
              {(() => {
                const resueltos  = Number(metricas.resueltos  ?? 0);
                const rechazados = Number(metricas.rechazados ?? 0);
                const cerrados   = resueltos + rechazados;
                const pct        = cerrados > 0 ? Math.round(resueltos / cerrados * 100) : 0;
                const color      = pct >= 75 ? "#16a34a" : pct >= 50 ? "#ca8a04" : "#dc2626";
                return (
                  <>
                    <div className="flex items-end gap-1">
                      <span className="text-[calc(18px+var(--fs-boost))] font-black leading-none" style={{ color }}>{pct}%</span>
                      <span className="text-[calc(10px+var(--fs-boost))] font-semibold mb-0.5" style={{ color: T.textMuted }}>tasa de éxito</span>
                    </div>
                    <div className="h-1.5 rounded-full overflow-hidden" style={{ background: T.border }}>
                      <div className="h-full rounded-full transition-all duration-1000"
                        style={{ width: `${pct}%`, background: `linear-gradient(90deg,${color},${color}88)`, boxShadow: `0 0 6px ${color}55` }} />
                    </div>
                    <div className="grid grid-cols-2 gap-1">
                      <div className="rounded-lg p-1" style={{ background: isDark ? "rgba(59,130,246,0.1)" : "#eff6ff", border: "1px solid rgba(59,130,246,0.2)" }}>
                        <p className="text-[calc(9px+var(--fs-boost))] font-black uppercase" style={{ color: "#3b82f6" }}>Pendientes</p>
                        <p className="text-[calc(10px+var(--fs-boost))] font-black" style={{ color: "#3b82f6" }}>{Number(metricas.pendientes ?? 0)}</p>
                      </div>
                      <div className="rounded-lg p-1" style={{ background: isDark ? "rgba(220,38,38,0.1)" : "#fef2f2", border: "1px solid rgba(220,38,38,0.2)" }}>
                        <p className="text-[calc(9px+var(--fs-boost))] font-black uppercase" style={{ color: "#dc2626" }}>Rechazados</p>
                        <p className="text-[calc(10px+var(--fs-boost))] font-black" style={{ color: "#dc2626" }}>{rechazados}</p>
                      </div>
                    </div>
                    <div className="pt-1" style={{ borderTop: `1px solid ${T.border}` }}>
                      <p className="text-[calc(9px+var(--fs-boost))]" style={{ color: T.textFaint }}>{resueltos} resueltas de {cerrados} cerradas</p>
                    </div>
                  </>
                );
              })()}
            </div>
          </div>

          {/* Prioridad + Top Puestos */}
          <div className="col-span-12 sm:col-span-6 lg:col-span-3 rounded-xl overflow-hidden flex flex-col" style={card}>
            <div className="px-2 py-1 flex items-center gap-1" style={hdr}>
              <div className="w-1 h-2.5 rounded-full" style={{ background: T.orange }} />
              <p className="text-[calc(9px+var(--fs-boost))] font-black uppercase tracking-widest" style={{ color: T.textMuted }}>Por Prioridad</p>
            </div>
            <div className="px-2 pt-1 pb-1 flex flex-col gap-0.5">
              {[{ l: "Urgente", c: "#dc2626", k: "p_urgente" }, { l: "Alta", c: "#ea580c", k: "p_alta" }, { l: "Media", c: "#ca8a04", k: "p_media" }, { l: "Baja", c: "#16a34a", k: "p_baja" }].map(({ l, c, k }) => {
                const n = Number(metricas[k] ?? 0);
                const pct = totalKpi > 0 ? Math.round(n / totalKpi * 100) : 0;
                return (
                  <div key={l} className="flex items-center gap-2">
                    <span className="w-1.5 h-1.5 rounded-full flex-shrink-0" style={{ background: c }} />
                    <span className="text-[calc(9px+var(--fs-boost))] font-semibold w-12 flex-shrink-0" style={{ color: T.text }}>{l}</span>
                    <div className="flex-1 h-1.5 rounded-full overflow-hidden" style={{ background: isDark ? "rgba(255,255,255,0.06)" : `${c}15` }}>
                      <div className="h-full rounded-full transition-all duration-700"
                        style={{ width: `${pct > 0 ? Math.max(pct, 4) : 0}%`, background: c }} />
                    </div>
                    <span className="text-[calc(9px+var(--fs-boost))] font-black w-4 text-right flex-shrink-0" style={{ color: c }}>{n}</span>
                  </div>
                );
              })}
            </div>
            <div className="mx-2" style={{ height: "1px", background: T.border }} />
            <div className="px-2 py-1 flex items-center gap-1">
              <div className="w-1 h-2.5 rounded-full" style={{ background: T.orange }} />
              <p className="text-[calc(9px+var(--fs-boost))] font-black uppercase tracking-widest" style={{ color: T.textMuted }}>Top Puestos</p>
            </div>
            <div className="px-2 pb-1 flex flex-col gap-0.5">
              {(() => {
                const top = topAreas;
                const maxN = top[0]?.[1] || 1;
                const rankColors = [T.orange, "#3b82f6", "#8b5cf6"];
                return top.length === 0
                  ? <p className="text-[calc(9px+var(--fs-boost))]" style={{ color: T.textFaint }}>Sin datos</p>
                  : top.map(([area, n], idx) => (
                    <div key={area} className="flex items-center gap-1.5">
                      <span className="text-[calc(9px+var(--fs-boost))] font-black w-3 flex-shrink-0 text-center" style={{ color: rankColors[idx] }}>#{idx + 1}</span>
                      <span className="text-[calc(9px+var(--fs-boost))] font-semibold flex-1 truncate" style={{ color: T.text }}>{area}</span>
                      <div className="w-10 h-1.5 rounded-full overflow-hidden flex-shrink-0" style={{ background: T.border }}>
                        <div className="h-full rounded-full transition-all duration-700"
                          style={{ width: `${Math.round(n / maxN * 100)}%`, background: rankColors[idx] }} />
                      </div>
                      <span className="text-[calc(9px+var(--fs-boost))] font-black w-4 text-right flex-shrink-0" style={{ color: rankColors[idx] }}>{n}</span>
                    </div>
                  ));
              })()}
            </div>
          </div>

        </div>

        {/* Filtros */}
        <div style={{ flexShrink: 0 }}>
          <FiltrosToolbar
            campos={camposFiltro}
            valores={filtros}
            onChange={(key, val) => { setFiltros(prev => ({ ...prev, [key]: val })); setPage(1); }}
            onLimpiar={limpiar}
            loading={cargando}
            T={T}
          >
            <button onClick={() => setModalReporte(true)}
              style={{ display: "flex", alignItems: "center", gap: "4px", padding: "3px 8px", borderRadius: "4px",
                fontSize: FS.etiqueta, fontWeight: 700, background: "#F47920", color: "#fff", border: "none", cursor: "pointer",
                whiteSpace: "nowrap", transition: "filter 0.15s" }}
              onMouseEnter={e => e.currentTarget.style.filter = "brightness(1.08)"}
              onMouseLeave={e => e.currentTarget.style.filter = "none"}>
              <FileDown size={10} strokeWidth={2.5} /> Generar Reporte
            </button>
            <button onClick={() => setVerConsumo(true)}
              title="Qué insumos se usan más, por área y por mes"
              style={{ display: "flex", alignItems: "center", gap: "4px", padding: "3px 8px", borderRadius: "4px",
                fontSize: FS.etiqueta, fontWeight: 700, background: "transparent", color: T.orange, border: `1px solid ${T.orange}`, cursor: "pointer",
                whiteSpace: "nowrap" }}>
              <BarChart3 size={10} strokeWidth={2.5} /> Consumo
            </button>
          </FiltrosToolbar>
        </div>

        {/* Tabla */}
        <div className="rounded-xl overflow-hidden flex flex-col" style={{ ...card, flex: "1 1 0", minHeight: "320px" }}>
          <div className="flex items-center justify-between px-3 py-2 flex-shrink-0" style={hdr}>
            <div className="flex items-center gap-1.5">
              <div className="w-0.5 h-3.5 rounded-full" style={{ background: T.orange }} />
              <p className="text-[calc(11px+var(--fs-boost))] font-black uppercase tracking-widest" style={{ color: T.textMuted }}>Registros</p>
            </div>
            <div className="flex items-center gap-2">
              {cargando && (
                <svg className="animate-spin" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke={T.orange} strokeWidth="2.5"><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>
              )}
              <span className="text-[calc(10px+var(--fs-boost))] font-bold px-2 py-0.5 rounded-full"
                style={{ background: T.bg, color: T.textMuted, border: `1px solid ${T.border}` }}>
                {totalCount} resultado{totalCount !== 1 ? "s" : ""}
              </span>
            </div>
          </div>

          <div className="overflow-y-auto overflow-x-auto" style={{ flex: "1 1 0", minHeight: 0, WebkitOverflowScrolling: "touch" }}>

            {/* Móvil (<640px) */}
            <div className="flex flex-col gap-2 p-2 sm:hidden">
              {solicitudes.length === 0
                ? <div className="flex flex-col items-center justify-center py-8 gap-2">
                    <Inbox size={20} style={{ color: T.textFaint }} />
                    <p className="text-[calc(11px+var(--fs-boost))] font-bold" style={{ color: T.textMuted }}>
                      {hayFiltros ? "Sin resultados" : "No hay solicitudes"}
                    </p>
                  </div>
                : solicitudes.map(s => {
                    const eBg    = ESTATUS_BG[s.estatus]    || "rgba(148,163,184,0.13)";
                    const eColor = ESTATUS_COLOR[s.estatus] || T.textMuted;
                    return (
                      <div key={s.id_solicitud ?? s.id_salida}
                        className="rounded-xl p-3 flex flex-col gap-2 active:scale-[0.98] transition-all cursor-pointer"
                        style={{ background: isDark ? "rgba(255,255,255,0.04)" : T.surfaceAlt, border: `1px solid ${T.border}` }}
                        onClick={() => (s.es_salida ? abrirHojaSalida(s) : setSolicitudVer(s))}>
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[calc(10px+var(--fs-boost))] font-black" style={{ color: s.es_salida ? "#0d9488" : T.orange }}>{s.folio_solicitud}</span>{s.es_soporte && <BadgeSoporte />}
                          <span className="px-2 py-0.5 rounded-full text-[calc(9px+var(--fs-boost))] font-bold" style={{ background: eBg, color: eColor }}>{s.estatus}</span>
                        </div>
                        <p className="text-[calc(11px+var(--fs-boost))] font-semibold leading-snug" style={{ color: T.text }}>{s.nombre_empleado || "-"}</p>
                        <div className="flex items-center justify-between">
                          <span className="flex items-center gap-1 text-[calc(10px+var(--fs-boost))] font-bold">
                            <span className="w-2 h-2 rounded-full" style={{ background: PCOLOR[s.prioridad] || "#94a3b8" }} />
                            <span style={{ color: PCOLOR[s.prioridad] || T.textMuted }}>{s.prioridad}</span>
                          </span>
                          <span className="text-[calc(10px+var(--fs-boost))]" style={{ color: T.textFaint }}>{s.direccion ? `${s.direccion} · ` : ""}{s.nombre_departamento || (s.es_salida && s.registrado_por ? `Registró: ${s.registrado_por}` : "—")}</span>
                        </div>
                        <div className="flex items-center justify-between pt-1" style={{ borderTop: `1px solid ${T.border}` }}>
                          <span className="text-[calc(9px+var(--fs-boost))]" style={{ color: T.textFaint }}>{fmt(s.fecha)}</span>
                          {s.es_salida && !s.anulada && s.id_salida_num && (
                            <span className="flex gap-1">
                            <button onClick={e => { e.stopPropagation(); setSalidaFecha(s); }}
                              className="px-2 py-0.5 rounded-lg text-[calc(9px+var(--fs-boost))] font-bold"
                              style={{ background: "rgba(13,148,136,0.08)", color: "#0d9488", border: "1px solid rgba(13,148,136,0.2)" }}>
                              Fecha
                            </button>
                            <button onClick={e => { e.stopPropagation(); setSalidaAnular(s); setMotivoAnul(""); }}
                              className="px-2 py-0.5 rounded-lg text-[calc(9px+var(--fs-boost))] font-bold"
                              style={{ background: "rgba(220,38,38,0.08)", color: "#dc2626", border: "1px solid rgba(220,38,38,0.2)" }}>
                              Anular
                            </button>
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })
              }
            </div>

            {/* Tablet (640–1023px) */}
            <div className="hidden sm:block lg:hidden">
              <table className="w-full border-separate border-spacing-0" style={{ minWidth: "560px" }}>
                <thead className="sticky top-0 z-10">
                  <tr style={{ background: isDark ? "#1c2030" : T.surfaceAlt }}>
                    {["Folio", "Empleado / Área", "Prioridad", "Estatus", "Fecha", ""].map((col, i) => (
                      <th key={i} className="text-left px-2 py-1.5 text-[calc(9px+var(--fs-boost))] font-black uppercase tracking-widest whitespace-nowrap"
                        style={{ color: T.textMuted, borderBottom: `1px solid ${T.border}` }}>
                        {col}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {solicitudes.length === 0 ? (
                    <tr><td colSpan={6}>
                      <div className="flex flex-col items-center justify-center py-10 gap-2">
                        <Inbox size={20} style={{ color: T.textFaint }} />
                        <p className="text-[calc(11px+var(--fs-boost))] font-bold" style={{ color: T.textMuted }}>
                          {hayFiltros ? "Sin resultados" : "No hay solicitudes registradas"}
                        </p>
                      </div>
                    </td></tr>
                  ) : solicitudes.map((s, i) => {
                    const bgRow  = i % 2 === 0 ? (isDark ? "#141720" : T.surface) : (isDark ? "#1c2030" : T.surfaceAlt);
                    const eBg    = ESTATUS_BG[s.estatus]    || "rgba(148,163,184,0.13)";
                    const eColor = ESTATUS_COLOR[s.estatus] || T.textMuted;
                    return (
                      <tr key={s.id_solicitud ?? s.id_salida}
                        style={{ background: bgRow, borderBottom: `1px solid ${T.border}` }}
                        onMouseEnter={e => e.currentTarget.style.background = isDark ? "rgba(244,121,32,0.05)" : "rgba(244,121,32,0.03)"}
                        onMouseLeave={e => e.currentTarget.style.background = bgRow}>
                        <td className="px-2 py-1.5">
                          <span className="font-mono text-[calc(9px+var(--fs-boost))] font-black" style={{ color: s.es_salida ? "#0d9488" : T.orange }}>{s.folio_solicitud}</span>{s.es_soporte && <BadgeSoporte />}
                        </td>
                        <td className="px-2 py-1.5" style={{ maxWidth: "160px" }}>
                          <span className="block truncate text-[calc(10px+var(--fs-boost))] font-semibold" style={{ color: T.text }}>{s.nombre_empleado || "-"}</span>
                          <span className="block text-[calc(9px+var(--fs-boost))] truncate" style={{ color: T.textMuted }}>{s.direccion ? `${s.direccion} · ` : ""}{s.nombre_departamento || (s.es_salida && s.registrado_por ? `Registró: ${s.registrado_por}` : "—")}</span>
                        </td>
                        <td className="px-2 py-1.5">
                          <span className="flex items-center gap-1 mt-0.5">
                            <span className="w-1.5 h-1.5 rounded-full" style={{ background: PCOLOR[s.prioridad] || "#94a3b8" }} />
                            <span className="text-[calc(9px+var(--fs-boost))] font-bold" style={{ color: PCOLOR[s.prioridad] || T.textMuted }}>{s.prioridad}</span>
                          </span>
                        </td>
                        <td className="px-2 py-1.5">
                          <span className="px-1.5 py-0.5 rounded-full text-[calc(9px+var(--fs-boost))] font-bold whitespace-nowrap" style={{ background: eBg, color: eColor }}>{s.estatus}</span>
                        </td>
                        <td className="px-2 py-1.5 text-[calc(9px+var(--fs-boost))] whitespace-nowrap" style={{ color: T.textMuted }}>{fmt(s.fecha)}</td>
                        <td className="px-2 py-1.5">
                          <div className="flex items-center gap-1">
                          <button onClick={() => (s.es_salida ? abrirHojaSalida(s) : setSolicitudVer(s))}
                            className="flex items-center gap-1 px-2 py-0.5 rounded-lg text-[calc(9px+var(--fs-boost))] font-bold transition-all hover:brightness-110 active:scale-95"
                            style={{ background: "rgba(244,121,32,0.08)", color: T.orange, border: "1px solid rgba(244,121,32,0.2)" }}>
                            {s.es_salida ? "Hoja" : "Ver"}
                          </button>
                          {s.es_salida && !s.anulada && s.id_salida_num && (<>
                            <button onClick={() => setSalidaFecha(s)}
                              title="Corregir la fecha de la salida"
                              className="flex items-center gap-1 px-2 py-0.5 rounded-lg text-[calc(9px+var(--fs-boost))] font-bold transition-all hover:brightness-110 active:scale-95"
                              style={{ background: "rgba(13,148,136,0.08)", color: "#0d9488", border: "1px solid rgba(13,148,136,0.2)" }}>
                              Fecha
                            </button>
                            <button onClick={() => { setSalidaAnular(s); setMotivoAnul(""); }}
                              title="Anular salida y regresar el stock"
                              className="flex items-center gap-1 px-2 py-0.5 rounded-lg text-[calc(9px+var(--fs-boost))] font-bold transition-all hover:brightness-110 active:scale-95"
                              style={{ background: "rgba(220,38,38,0.08)", color: "#dc2626", border: "1px solid rgba(220,38,38,0.2)" }}>
                              Anular
                            </button>
                          </>)}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Desktop (≥1024px) */}
            <div className="hidden lg:block">
              <table className="w-full border-separate border-spacing-0" style={{ minWidth: "860px" }}>
                <thead className="sticky top-0 z-10">
                  <tr style={{ background: isDark ? "#1c2030" : T.surfaceAlt }}>
                    {["Folio", "Empleado / Área", "Sucursal", "Prioridad", "Estatus", "Insumos", "Piezas", "Autorizados", "Fecha", ""].map((col, i) => (
                      <th key={i} className="text-left px-2 py-1.5 text-[calc(9px+var(--fs-boost))] font-black uppercase tracking-widest whitespace-nowrap"
                        style={{ color: T.textMuted, borderBottom: `1px solid ${T.border}` }}>
                        {col}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {solicitudes.length === 0 ? (
                    <tr><td colSpan={10}>
                      <div className="flex flex-col items-center justify-center py-12 gap-2">
                        <Inbox size={22} style={{ color: T.textFaint }} />
                        <p className="text-[calc(11px+var(--fs-boost))] font-bold" style={{ color: T.textMuted }}>
                          {hayFiltros ? "Sin resultados" : "No hay solicitudes registradas"}
                        </p>
                      </div>
                    </td></tr>
                  ) : solicitudes.map((s, i) => {
                    const bgRow  = i % 2 === 0 ? (isDark ? "#141720" : T.surface) : (isDark ? "#1c2030" : T.surfaceAlt);
                    const eBg    = ESTATUS_BG[s.estatus]    || "rgba(148,163,184,0.13)";
                    const eColor = ESTATUS_COLOR[s.estatus] || T.textMuted;
                    return (
                      <tr key={s.id_solicitud ?? s.id_salida}
                        style={{ background: bgRow, borderBottom: `1px solid ${T.border}` }}
                        onMouseEnter={e => e.currentTarget.style.background = isDark ? "rgba(244,121,32,0.05)" : "rgba(244,121,32,0.03)"}
                        onMouseLeave={e => e.currentTarget.style.background = bgRow}>
                        <td className="px-2 py-1.5">
                          <span className="font-mono text-[calc(9px+var(--fs-boost))] font-black" style={{ color: s.es_salida ? "#0d9488" : T.orange }}>{s.folio_solicitud}</span>{s.es_soporte && <BadgeSoporte />}
                        </td>
                        <td className="px-2 py-1.5">
                          <span className="block text-[calc(10px+var(--fs-boost))] font-semibold" style={{ color: T.text }}>{s.nombre_empleado || "-"}</span>
                          <span className="block text-[calc(9px+var(--fs-boost))]" style={{ color: T.textMuted }}>{s.direccion ? `${s.direccion} · ` : ""}{s.nombre_departamento || (s.es_salida && s.registrado_por ? `Registró: ${s.registrado_por}` : "—")}</span>
                        </td>
                        <td className="px-2 py-1.5 text-[calc(10px+var(--fs-boost))]" style={{ color: T.textMuted }}>{s.nombre_sucursal || "-"}</td>
                        <td className="px-2 py-1.5">
                          <span className="flex items-center gap-1 mt-0.5">
                            <span className="w-1.5 h-1.5 rounded-full" style={{ background: PCOLOR[s.prioridad] || "#94a3b8" }} />
                            <span className="text-[calc(9px+var(--fs-boost))] font-bold" style={{ color: PCOLOR[s.prioridad] || T.textMuted }}>{s.prioridad}</span>
                          </span>
                        </td>
                        <td className="px-2 py-1.5">
                          <span className="px-1.5 py-0.5 rounded-full text-[calc(9px+var(--fs-boost))] font-bold whitespace-nowrap" style={{ background: eBg, color: eColor }}>{s.estatus}</span>
                        </td>
                        <td className="px-2 py-1.5 text-[calc(10px+var(--fs-boost))]" style={{ color: T.textMuted }}>{s.total_insumos ?? "-"}</td>
                        <td className="px-2 py-1.5 text-[calc(10px+var(--fs-boost))]" style={{ color: T.textMuted }}>{s.total_piezas ?? "-"}</td>
                        {/* Pedidos autorizados: piezas que el admin aprobó */}
                        <td className="px-2 py-1.5">
                          {(() => {
                            const aut = Number(s.total_autorizadas) || 0;
                            const ped = Number(s.total_piezas) || 0;
                            const sinAutorizar = s.es_salida || s.estatus === "En proceso";
                            const color = aut === 0
                              ? T.textFaint
                              : aut < ped ? "#d97706" : "#16a34a";
                            return (
                              <span className="flex flex-col items-start leading-tight">
                                <span className="text-[calc(10px+var(--fs-boost))] font-bold" style={{ color }} title="Piezas autorizadas por el administrador">
                                  {sinAutorizar ? "—" : aut}
                                </span>
                                {!sinAutorizar && aut > 0 && (
                                  <span className="text-[calc(9px+var(--fs-boost))]" style={{ color: T.textFaint }}>
                                    de {s.insumos_autorizados ?? 0}/{s.total_insumos ?? 0} insumos
                                  </span>
                                )}
                              </span>
                            );
                          })()}
                        </td>
                        <td className="px-2 py-1.5 text-[calc(9px+var(--fs-boost))] whitespace-nowrap" style={{ color: T.textMuted }}>{fmt(s.fecha)}</td>
                        <td className="px-2 py-1.5">
                          <div className="flex items-center gap-1">
                          <button onClick={() => (s.es_salida ? abrirHojaSalida(s) : setSolicitudVer(s))}
                            className="flex items-center gap-1 px-2 py-0.5 rounded-lg text-[calc(9px+var(--fs-boost))] font-bold transition-all hover:brightness-110 active:scale-95"
                            style={{ background: "rgba(244,121,32,0.08)", color: T.orange, border: "1px solid rgba(244,121,32,0.2)" }}>
                            {s.es_salida ? "Hoja" : "Ver"}
                          </button>
                          {s.es_salida && !s.anulada && s.id_salida_num && (<>
                            <button onClick={() => setSalidaFecha(s)}
                              title="Corregir la fecha de la salida"
                              className="flex items-center gap-1 px-2 py-0.5 rounded-lg text-[calc(9px+var(--fs-boost))] font-bold transition-all hover:brightness-110 active:scale-95"
                              style={{ background: "rgba(13,148,136,0.08)", color: "#0d9488", border: "1px solid rgba(13,148,136,0.2)" }}>
                              Fecha
                            </button>
                            <button onClick={() => { setSalidaAnular(s); setMotivoAnul(""); }}
                              title="Anular salida y regresar el stock"
                              className="flex items-center gap-1 px-2 py-0.5 rounded-lg text-[calc(9px+var(--fs-boost))] font-bold transition-all hover:brightness-110 active:scale-95"
                              style={{ background: "rgba(220,38,38,0.08)", color: "#dc2626", border: "1px solid rgba(220,38,38,0.2)" }}>
                              Anular
                            </button>
                          </>)}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Paginación — componente compartido (mismo estilo que Personal) */}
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

    {verConsumo && <ModalConsumo T={T} onClose={() => setVerConsumo(false)} />}

    {salidaFecha && (
      <ModalCorregirFechaSalida T={T} salida={salidaFecha}
        onClose={() => setSalidaFecha(null)}
        onGuardado={() => { cargar(filtrosRef.current, page, limit); cargarMetricas(); }} />
    )}

    {salidaAnular && (
      <Modal T={T} variant="danger" title={`Anular ${salidaAnular.folio}`} subtitle="Anular salida"
        icon={<Ban size={15} />} loading={anulando} confirmLabel="Anular salida"
        onClose={() => !anulando && setSalidaAnular(null)}
        onConfirm={async () => {
          if (motivoAnul.trim().length < 5) { toast.error("Escribe el motivo (mínimo 5 caracteres)"); return; }
          setAnulando(true);
          try {
            const r = await apiFetch(`/api/solicitudes/salidas/${salidaAnular.id_salida_num}/anular`, {
              method: "POST", body: { motivo: motivoAnul.trim() },
            });
            const d = await r.json().catch(() => ({}));
            if (!r.ok) throw new Error(d?.error || `HTTP ${r.status}`);
            toast.success(`Salida ${d.folio} anulada: el stock se regresó al inventario`);
            setSalidaAnular(null);
            cargar(filtrosRef.current, page, limit); cargarMetricas();
          } catch (e) {
            toast.error(e.message || "No se pudo anular la salida");
          } finally {
            setAnulando(false);
          }
        }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <p style={{ margin: 0, fontSize: "calc(13px + var(--fs-boost))", color: T.text }}>
            Se regresarán al inventario <b>{salidaAnular.total_piezas} pieza{salidaAnular.total_piezas !== 1 ? "s" : ""}</b> de {salidaAnular.total_insumos} insumo{salidaAnular.total_insumos !== 1 ? "s" : ""}:
          </p>
          <ul style={{ margin: 0, paddingLeft: 18, fontSize: "calc(12px + var(--fs-boost))", color: T.textMuted, maxHeight: 140, overflowY: "auto" }}>
            {(salidaAnular.rows || []).map(r => <li key={r.id_movimiento}>{r.nombre_insumo} × {r.cantidad}</li>)}
          </ul>
          <p style={{ margin: 0, fontSize: "calc(12px + var(--fs-boost))", color: T.textMuted }}>
            La salida no se borra: queda marcada como <b>Anulada</b> con el motivo. Si estaba mal capturada, después regístrala de nuevo correctamente.
          </p>
          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: "calc(11px + var(--fs-boost))", fontWeight: 700, color: T.textMuted }}>
            MOTIVO DE LA ANULACIÓN
            <textarea value={motivoAnul} onChange={e => setMotivoAnul(e.target.value)} maxLength={500} rows={3} autoFocus
              placeholder="Ej. Se capturó la cantidad equivocada"
              style={{ resize: "vertical", padding: 8, borderRadius: 6, fontSize: "calc(13px + var(--fs-boost))", border: `1px solid ${T.border}`, background: T.bg, color: T.text }} />
          </label>
        </div>
      </Modal>
    )}

    {modalReporte && (
      <ModalReporte
        T={T}
        admins={[]}
        generando={generando}
        onClose={() => setModalReporte(false)}
        onGenerar={generarReporte}
      />
    )}
    </>
  )
}



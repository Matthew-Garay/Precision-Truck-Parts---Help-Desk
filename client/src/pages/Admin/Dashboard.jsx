/**
 * Dashboard.jsx
 *
 * Contenedor principal del rol Administrador: navegación lateral, encabezado,
 * métricas de tickets y solicitudes, y enrutamiento interno a cada sección
 * (incidencias, insumos, inventario, personal, manuales, rendimiento).
 *
 * Export default: AdminDashboard
 * Props: usuario, onLogout, onUsuarioActualizado.
 * Endpoints: GET /api/tickets, /api/tickets/metricas,
 *    /api/solicitudes/pendientes, /api/solicitudes/inventario.
 * Tiempo real: Socket.io (use-socket) para tickets/solicitudes nuevas y
 *    alertas de stock.
 *
 * @module client/pages/Admin/Dashboard
 * @requires react
 * @requires react-router-dom
 * @requires lucide-react
 * @requires ./VistaTicket.jsx
 * @requires ./VistaSolicitud.jsx
 * @requires ./HistorialIncidencias.jsx
 * @requires ./Inventario.jsx
 * @requires ./Personal.jsx
 * @requires ./ManualesIncidencias.jsx
 * @requires ./ConfiguracionPerfil.jsx
 * @requires ./HistorialInsumos.jsx
 * @requires ./RendimientoTecnicos.jsx
 * @requires ../../services/api-client.js
 * @requires ../../context/theme-context.js
 * @requires ../../hooks/use-auto-refresh.js
 * @requires ../../components/DashboardShared.jsx
 * @requires ../../components/CampanaNotificaciones.jsx
 * @requires ../../hooks/use-ticket-notification.js
 * @exports AdminDashboard (default)
 */
import { useState, useEffect, useCallback, useRef, lazy, Suspense } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import {
  LayoutDashboard, Users, Package, FileText, BookOpen, Settings,
  LogOut, Menu, X, Sun, Moon, ClipboardList, TrendingUp, BarChart3, Tv
} from "lucide-react";
import { hoyISO } from '../../utils/fechas.js';
import { apiFetch, API_ROUTES } from '../../services/api-client.js';
import { useTheme } from '../../context/theme-context.js';
import { useAutoRefresh } from '../../hooks/use-auto-refresh.js';
import { SeccionEstadisticas, SeccionMetricas, KanbanBoard, PanelDerecho } from '../../components/DashboardShared.jsx';
import CampanaNotificaciones from '../../components/CampanaNotificaciones.jsx';
import { useTicketNotification } from '../../hooks/use-ticket-notification.js';
// Cada pantalla se descarga solo cuando se abre (antes todas venían en el
// archivo inicial: 1.6 MB). Ver <Suspense> en el área de contenido.
const VistaTicket = lazy(() => import('./VistaTicket.jsx'));
const VistaSolicitud = lazy(() => import('./VistaSolicitud.jsx'));
const HistorialIncidencias = lazy(() => import('./HistorialIncidencias.jsx'));
const Inventario = lazy(() => import('./Inventario.jsx'));
const Personal = lazy(() => import('./Personal.jsx'));
const ManualesIncidencias = lazy(() => import('./ManualesIncidencias.jsx'));
const ConfiguracionPerfil = lazy(() => import('./ConfiguracionPerfil.jsx'));
const HistorialInsumos = lazy(() => import('./HistorialInsumos.jsx'));
const RendimientoTecnicos = lazy(() => import('./RendimientoTecnicos.jsx'));

const NAV = [
  { icon: LayoutDashboard, label: "Dashboard",               path: "/admin/dashboard"     },
  { icon: FileText,        label: "Historial de Incidencias", path: "/admin/historial"     },
  { icon: ClipboardList,   label: "Historial de Insumos",    path: "/admin/insumos"       },
  { icon: Package,         label: "Inventario",              path: "/admin/inventario"    },
  { icon: TrendingUp,      label: "Rendimiento Técnicos",    path: "/admin/rendimiento"   },
  { icon: Users,           label: "Personal",                path: "/admin/personal"      },
  { icon: BookOpen,        label: "Manuales de Incidencias", path: "/admin/manuales"      },
  { icon: Settings,        label: "Configuración",           path: "/admin/configuracion" },
];

function SidebarContent({ T, activo, onNavigate, onClose, onLogout }) {
  return (
    <div className="relative flex flex-col h-full" style={{ fontFamily: "var(--font-sans, 'Inter','Segoe UI',sans-serif)" }}>
      <div className="flex flex-col items-center justify-center px-4"
        style={{ borderBottom: `1px solid rgba(255,255,255,0.06)`, paddingTop: "clamp(16px,2.5vh,28px)", paddingBottom: "clamp(14px,2vh,24px)" }}>
        <button onClick={() => onNavigate("/admin/dashboard")} className="focus:outline-none" style={{ cursor: "pointer" }}>
          <img src="/assets/img/logo.png" alt="Precision HelpDesk"
            className="object-contain"
            style={{ height: "clamp(72px,10vh,110px)", width: "auto", maxWidth: "200px", mixBlendMode: "screen" }} />
        </button>
      </div>
      {onClose && (
        <button onClick={onClose} className="absolute top-4 right-4 transition-colors"
          style={{ color: T.sidebarText }}
          onMouseEnter={e => e.currentTarget.style.color = "#fff"}
          onMouseLeave={e => e.currentTarget.style.color = T.sidebarText}>
          <X size={17} />
        </button>
      )}
      <p className="px-5 pb-2 font-bold uppercase tracking-[0.18em]"
        style={{ color: "rgba(255,255,255,0.45)", fontSize: "var(--fs-label)", paddingTop: "clamp(8px,1.5vh,20px)" }}>Menú principal</p>
      <div style={{ height: "1px", background: "rgba(255,255,255,0.18)", marginLeft: "20px", marginRight: "20px", marginBottom: "6px" }} />
      <nav className="flex flex-col gap-0.5 flex-1 px-3">
        {NAV.map((item, i) => (
          <button key={i} onClick={() => { onNavigate(item.path); onClose?.(); }}
            className="flex items-center gap-3 px-3 rounded-xl transition-all w-full text-left"
            style={{
              background: activo === i ? `linear-gradient(135deg, ${T.orange}, #d97400)` : "transparent",
              color: activo === i ? "#fff" : T.sidebarText,
              boxShadow: activo === i ? `0 4px 12px rgba(244,121,32,0.35)` : "none",
              paddingTop: "clamp(6px,0.9vh,10px)",
              paddingBottom: "clamp(6px,0.9vh,10px)",
              fontFamily: "var(--font-sans, 'Inter','Segoe UI',sans-serif)",
            }}
            onMouseEnter={e => { if (activo !== i) { e.currentTarget.style.background = "rgba(255,255,255,0.06)"; e.currentTarget.style.color = "#fff"; }}}
            onMouseLeave={e => { if (activo !== i) { e.currentTarget.style.background = "transparent"; e.currentTarget.style.color = T.sidebarText; }}}>
            <item.icon size={16} strokeWidth={activo === i ? 2.5 : 1.8} style={{ flexShrink: 0, width: "var(--icon-nav)", height: "var(--icon-nav)" }} />
            <span style={{ fontSize: "var(--fs-nav)", fontWeight: activo === i ? 700 : 500, lineHeight: "1.3", flex: 1 }}>{item.label}</span>
          </button>
        ))}
      </nav>
      <div className="px-3 pb-4 pt-2" style={{ borderTop: `1px solid rgba(255,255,255,0.06)` }}>
        <button className="flex items-center gap-3 px-3 py-2.5 rounded-xl transition-all w-full"
          style={{ color: T.sidebarText, fontFamily: "var(--font-sans, 'Inter','Segoe UI',sans-serif)" }}
          onMouseEnter={e => { e.currentTarget.style.background = "rgba(239,68,68,0.1)"; e.currentTarget.style.color = "#ef4444"; }}
          onMouseLeave={e => { e.currentTarget.style.background = "transparent"; e.currentTarget.style.color = T.sidebarText; }}
          onClick={onLogout}>
          <LogOut size={16} strokeWidth={1.8} style={{ flexShrink: 0 }} />
          <span style={{ fontSize: "var(--fs-nav)", fontWeight: 500 }}>Cerrar sesión</span>
        </button>
      </div>
    </div>
  );
}

function DashboardContent({ T, usuario, tickets = [], solicitudes = [], metricas, metricasSol, onVerTicket, onVerSolicitud }) {
  return (
    <div className="flex flex-col" style={{ background: T.bg, height: "100%", overflowY: "auto" }}>
      <div className="flex-shrink-0" style={{ padding: "var(--content-pt) var(--content-px) 0" }}>
        <div className="flex justify-end mb-1.5">
          {/* Reporte imprimible para dirección (ventana pequeña, como los demás reportes) */}
          <button
            onClick={() => window.open(`/print/indicadores?mes=${hoyISO().slice(0, 7)}`, "_blank", "width=1200,height=800")}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[calc(11px+var(--fs-boost))] font-bold transition-all hover:brightness-110 active:scale-95"
            style={{ background: "rgba(244,121,32,0.10)", color: T.orange, border: "1px solid rgba(244,121,32,0.25)" }}
            title="Tickets, tiempos, meta de 2 días y consumo de insumos del mes, listo para imprimir">
            <BarChart3 size={13} /> Reporte mensual para dirección
          </button>
        </div>
        <SeccionMetricas T={T} metricas={metricas} />
        {/* solicitudes = solo las pendientes (para el tablero); metricasSol = totales reales
            de solicitudes y salidas internas, para que las estadísticas no cuenten solo pendientes */}
        <SeccionEstadisticas T={T} tickets={tickets} solicitudes={solicitudes} metricasSolicitudes={metricasSol} />
      </div>
      <div className="flex-shrink-0" style={{ padding: "4px var(--content-px) 10px" }}>
        <KanbanBoard T={T} tickets={tickets} solicitudes={solicitudes} onVerTicket={onVerTicket} onVerSolicitud={onVerSolicitud} inline />
      </div>
    </div>
  );
}

function AdminDashboardInner({ usuario, onLogout, onUsuarioActualizado }) {
  const { dark, toggleDark, T } = useTheme();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [tickets, setTickets]         = useState([]);
  const [solicitudes, setSolicitudes]  = useState([]);
  const [metricas, setMetricas]        = useState(null);
  const [metricasSol, setMetricasSol]  = useState(null);
  // Sube cada vez que cambia el stock (entrada, salida, salida interna, anulación,
  // solicitud aceptada) para que Inventario e Historial recarguen al momento.
  const [versionInventario, setVersionInventario] = useState(0);
  const [ticketVer, setTicketVer]     = useState(null);
  const [solicitudVer, setSolicitudVer] = useState(null);
  const [errorRed, setErrorRed]       = useState(false);
  const [ultimaActualizacion, setUltimaActualizacion] = useState(null);

  const recargarHistorialRef  = useRef(null);
  const cargarTicketsRef      = useRef(null);
  const cargarMetricasRef     = useRef(null);
  const cargarSolicitudesRef  = useRef(null);
  const cargarMetricasSolRef  = useRef(null);
  const ticketsRef            = useRef(tickets);
  ticketsRef.current          = tickets;
  const solicitudesRef        = useRef(solicitudes);
  solicitudesRef.current      = solicitudes;

  // navigate y location deben declararse ANTES de useTicketNotification
  // para que onNavegar pueda hacer referencia a navigate en su closure.
  const navigate  = useNavigate();
  const location  = useLocation();

  const recargaTimerRef = useRef(null);
  const tiposPendientesRef = useRef(new Set());
  const { notificaciones, onDismiss, onDismissAll, onClickNotif } =
    useTicketNotification({
      usuario,
      // Cada aviso en vivo recarga lo que cambió (agrupado: varios avisos
      // seguidos = una sola recarga). La consulta cada 2 min queda de respaldo.
      onEvento: useCallback((tipo) => {
        // Se juntan los tipos que llegan dentro de 400 ms: antes solo se atendía
        // el último y, por ejemplo, un ticket seguido de un movimiento de
        // inventario dejaba sin recargar los tickets.
        tiposPendientesRef.current.add(tipo);
        clearTimeout(recargaTimerRef.current);
        recargaTimerRef.current = setTimeout(() => {
          const tipos = [...tiposPendientesRef.current];
          tiposPendientesRef.current.clear();
          if (tipos.some(t => t.startsWith("ticket"))) {
            cargarTicketsRef.current?.();
            cargarMetricasRef.current?.();
            recargarHistorialRef.current?.();
          }
          const tocaSolicitudes = tipos.some(t => t.startsWith("solicitud"));
          const tocaStock = tipos.some(t => t === "inventario:movimiento" || t === "insumo:stock_critico");
          if (tocaSolicitudes) cargarSolicitudesRef.current?.();
          if (tocaSolicitudes || tocaStock) {
            cargarMetricasSolRef.current?.();
            setVersionInventario(v => v + 1);
          }
        }, 400);
      }, []),
      onNavegar: useCallback((tipo, data) => {
        const RECARGA = new Set(["ticket:nuevo","solicitud:nueva","ticket:calificado","tickets:vencidos","ticket:sla_warning","ticket:actualizado","ticket:en_atencion"]);
        if (RECARGA.has(tipo)) {
          cargarTicketsRef.current?.();
          cargarMetricasRef.current?.();
          recargarHistorialRef.current?.();
          if (tipo === "solicitud:nueva" || tipo === "solicitud:actualizada") cargarSolicitudesRef.current?.();
        }

        // Abrir detalle del ticket desde cualquier sección activa:
        // primero navegar al dashboard (donde VistaTicket se renderiza),
        // luego setear el ticket para mostrarlo.
        if (["ticket:nuevo","ticket:calificado","ticket:sla_warning","ticket:actualizado","ticket:en_atencion","ticket:sin_atender"].includes(tipo) && data?.id_ticket) {
          const abrirTicket = (t) => {
            if (!t?.id_ticket) return;
            navigate("/admin/dashboard");
            setTicketVer(t);
          };
          const enMemoria = ticketsRef.current.find(tk => tk.id_ticket === data.id_ticket);
          if (enMemoria) {
            abrirTicket(enMemoria);
          } else {
            apiFetch(API_ROUTES.TICKET(data.id_ticket))
              .then(r => r.ok ? r.json() : null)
              .then(abrirTicket)
              .catch(() => {});
          }
        }

        if ((tipo === "solicitud:nueva" || tipo === "solicitud:actualizada") && data?.id_solicitud) {
          navigate("/admin/dashboard");
          setSolicitudVer({ id_solicitud: data.id_solicitud });
        }
      }, [navigate]),
    });

  const activoIdx  = NAV.findIndex(n => n.path === location.pathname);
  const activo     = activoIdx === -1 ? 0 : activoIdx;
  const onNavigate = (path) => { setTicketVer(null); setSolicitudVer(null); navigate(path); };

  useEffect(() => {
    setTicketVer(null); setSolicitudVer(null);
  }, [location.pathname]);

  const nombreCompleto = [usuario.nombre, usuario.ap_paterno, usuario.ap_materno].filter(Boolean).join(" ") || "-";
  const departamento   = usuario.departamento || "-";
  const sucursal       = usuario.sucursal || usuario.nombre_sucursal || "-";

  const ticketVerRef = useRef(null);
  ticketVerRef.current = ticketVer;

  const cargarTickets = useCallback(() =>
    apiFetch(`/api/tickets?limit=500&page=1`)
      .then(r => r.json())
      .then(data => {
        setErrorRed(false);
        setUltimaActualizacion(new Date());
        const lista = Array.isArray(data) ? data : (Array.isArray(data?.data) ? data.data : []);
        setTickets(prev => JSON.stringify(prev) === JSON.stringify(lista) ? prev : lista);
        if (ticketVerRef.current) {
          const actualizado = lista.find(t => t.id_ticket === ticketVerRef.current.id_ticket);
          if (actualizado) setTicketVer(actualizado);
        }
      })
      .catch((err) => { console.error("[Admin] Error cargando tickets:", err.message); setErrorRed(true); })
  , []);

  const cargarSolicitudes = useCallback(() =>
    apiFetch(API_ROUTES.SOLICITUDES_PEND)
      .then(r => r.json())
      .then(data => {
        const lista = Array.isArray(data) ? data : (Array.isArray(data?.data) ? data.data : []);
        setSolicitudes(lista);
      })
      .catch(err => console.error("[Admin] Error cargando solicitudes pendientes:", err.message))
  , []);

  // Totales de TODAS las solicitudes y salidas internas (no solo pendientes).
  const cargarMetricasSol = useCallback(() =>
    apiFetch(`/api/solicitudes/metricas`)
      .then(r => r.json())
      .then(data => { if (data?.total !== undefined) setMetricasSol(data); })
      .catch((err) => console.error("[Admin] Error cargando métricas de solicitudes:", err.message))
  , []);

  const cargarMetricas = useCallback(() =>
    apiFetch(`/api/tickets/metricas`)
      .then(r => r.json())
      .then(data => setMetricas(data))
      .catch((err) => console.error("[Admin] Error cargando metricas:", err.message))
  , []);

  useEffect(() => {
    cargarTicketsRef.current     = cargarTickets;
    cargarMetricasRef.current    = cargarMetricas;
    cargarSolicitudesRef.current = cargarSolicitudes;
    cargarMetricasSolRef.current = cargarMetricasSol;
  }, [cargarTickets, cargarMetricas, cargarSolicitudes, cargarMetricasSol]);

  // Carga al abrir + refresco cada 2 min (useAutoRefresh ya carga al montar;
  // antes se cargaba DOS veces). Los tickets los usa también el panel
  // derecho en cualquier pantalla; métricas y solicitudes pendientes solo se
  // muestran en el Tablero, así que solo se piden ahí.
  const enTablero = location.pathname === "/admin/dashboard" || location.pathname === "/admin";
  useAutoRefresh(() => { cargarTickets(); }, 120000, [cargarTickets]);
  useAutoRefresh(() => {
    if (!enTablero) return;
    cargarMetricas();
    cargarSolicitudes();
    cargarMetricasSol();
  }, 120000, [enTablero, cargarMetricas, cargarSolicitudes, cargarMetricasSol]);

  const tituloHeader = ticketVer
    ? ticketVer.folio_ticket
    : solicitudVer
      ? solicitudVer.folio_solicitud
      : (NAV[activo]?.label || "Dashboard");

  return (
    <div
      className="flex h-[100dvh] w-full overflow-hidden"
      style={{ fontFamily: "var(--font-sans, 'Inter','Segoe UI',sans-serif)", background: T.bg }}
    >
      {/* Sidebar desktop — visible en lg+ */}
      <aside className="hidden lg:flex flex-shrink-0 flex-col sticky top-0 h-[100dvh] overflow-hidden"
        style={{ width: "var(--sidebar-w)", minWidth: 0, background: "#000000", boxShadow: "2px 0 12px rgba(0,0,0,0.15)" }}>
        <SidebarContent T={T} activo={activo} onNavigate={onNavigate} onLogout={onLogout} />
      </aside>

      {/* Sidebar mobile — drawer off-canvas */}
      {sidebarOpen && (
        <>
          <div className="fixed inset-0 z-40 bg-black/60 lg:hidden" onClick={() => setSidebarOpen(false)} />
          <aside className="fixed top-0 left-0 z-50 flex flex-col h-[100dvh] overflow-y-auto lg:hidden"
            style={{ width: "min(260px, 80vw)", background: "#000000" }}>
            <SidebarContent T={T} activo={activo} onNavigate={onNavigate} onClose={() => setSidebarOpen(false)} onLogout={onLogout} />
          </aside>
        </>
      )}

      {/* Contenido principal */}
      <div className="flex flex-col flex-1 min-w-0">

        <header
          className="flex-shrink-0 z-30 flex items-center justify-between px-3 md:px-5"
          style={{ background: T.surface, borderBottom: `1px solid ${T.border}`, height: "var(--header-h)", boxShadow: "0 1px 4px rgba(0,0,0,0.05)" }}
        >
          {errorRed && (
            <div className="absolute top-0 left-0 right-0 z-50 flex items-center justify-center gap-2 py-1 text-[calc(11px+var(--fs-boost))] font-bold"
              style={{ background: "#dc2626", color: "#fff" }}>
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none"><path d="M12 8v4m0 4h.01" stroke="#fff" strokeWidth="2.5" strokeLinecap="round"/><circle cx="12" cy="12" r="9" stroke="#fff" strokeWidth="2"/></svg>
              <span className="hidden sm:inline">Sin conexión con el servidor -</span> datos desactualizados
            </div>
          )}

          {/* Izquierda: hamburguesa + título */}
          <div className="flex items-center gap-2 min-w-0">
            <button
              className="lg:hidden flex items-center justify-center w-9 h-9 rounded-xl flex-shrink-0"
              style={{ background: T.surfaceAlt, color: T.textMuted, border: `1px solid ${T.border}` }}
              onClick={() => setSidebarOpen(true)}
            >
              <Menu size={17} />
            </button>
            <div className="flex flex-col justify-center min-w-0">
              <div className="flex items-center gap-2">
                <div className="w-0.5 h-5 rounded-full flex-shrink-0" style={{ background: `linear-gradient(180deg,${T.orange},#ffb347)` }} />
                <h1 className="text-[calc(12px+var(--fs-boost))] sm:text-[calc(13px+var(--fs-boost))] font-black tracking-tight truncate" style={{ color: T.text }}>
                  {tituloHeader}
                </h1>
              </div>
              <p className="hidden sm:block text-[calc(9px+var(--fs-boost))] font-medium ml-3 truncate" style={{ color: T.textMuted }}>
                Panel de Administración
              </p>
            </div>
          </div>

          {/* Derecha: hora + modo + campana */}
          <div className="flex items-center gap-1.5 flex-shrink-0">
            {ultimaActualizacion && !errorRed && (
              <span className="hidden xl:flex items-center gap-1 text-[calc(9px+var(--fs-boost))] px-2 py-1 rounded-lg"
                style={{ color: T.textFaint, background: T.surfaceAlt, border: `1px solid ${T.border}` }}>
                <span className="w-1.5 h-1.5 rounded-full" style={{ background: "#16a34a" }}/>
                {ultimaActualizacion.toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit" })}
              </span>
            )}
            <button
              onClick={() => toggleDark(!dark)}
              className="flex items-center justify-center w-9 h-9 rounded-xl transition-all"
              style={{ background: T.surfaceAlt, color: dark ? "#f59e0b" : T.textMuted, border: `1px solid ${T.border}` }}
            >
              {dark ? <Sun size={14} /> : <Moon size={14} />}
            </button>
            <button
              type="button"
              onClick={() => navigate("/admin/monitor")}
              aria-label="Abrir monitor del help desk"
              title="Monitor del help desk"
              className="flex items-center justify-center w-9 h-9 rounded-xl transition-all"
              style={{ background: T.surfaceAlt, color: T.textMuted, border: `1px solid ${T.border}` }}
            >
              <Tv size={14} />
            </button>
            <CampanaNotificaciones
              T={T}
              notificaciones={notificaciones}
              onDismiss={onDismiss}
              onDismissAll={onDismissAll}
              onClickNotif={onClickNotif}
            />
          </div>
        </header>

        <div className="flex-1 min-h-0 overflow-hidden">
          <Suspense fallback={<div className="flex items-center justify-center py-20 text-[calc(12px+var(--fs-boost))] font-semibold" style={{ color: T.textMuted }}>Cargando…</div>}>
          {ticketVer ? (
            <div className="h-full overflow-y-auto"><VistaTicket T={T} ticket={ticketVer} onVolver={() => { setTicketVer(null); cargarTickets(); }} esAdmin usuario={usuario} /></div>
          ) : solicitudVer ? (
            <div className="h-full overflow-y-auto"><VistaSolicitud T={T} id_solicitud={solicitudVer.id_solicitud} esAdmin onBack={() => setSolicitudVer(null)} /></div>
          ) : activo === 0 ? (
            <DashboardContent T={T} usuario={usuario} tickets={tickets} solicitudes={solicitudes} metricas={metricas} metricasSol={metricasSol} onVerTicket={setTicketVer} onVerSolicitud={setSolicitudVer} />
          ) : activo === 1 ? (
            <HistorialIncidencias T={T} usuario={usuario} onVerTicket={setTicketVer} onRecargarRef={recargarHistorialRef} />
          ) : activo === 2 ? (
            <div className="h-full overflow-hidden"><HistorialInsumos T={T} versionInventario={versionInventario} /></div>
          ) : activo === 3 ? (
            <div className="h-full overflow-y-auto"><Inventario T={T} versionInventario={versionInventario} /></div>
          ) : activo === 4 ? (
            <div className="h-full overflow-y-auto"><RendimientoTecnicos T={T} /></div>
          ) : activo === 5 ? (
            <div className="h-full overflow-y-auto"><Personal T={T} /></div>
          ) : activo === 6 ? (
            <div className="h-full overflow-y-auto" style={{ scrollBehavior: "smooth", overscrollBehavior: "contain" }}><ManualesIncidencias T={T} /></div>
          ) : activo === 7 ? (
            <div className="h-full overflow-y-auto"><ConfiguracionPerfil T={T} usuario={usuario} onUsuarioActualizado={onUsuarioActualizado} /></div>
          ) : (
            <div className="flex items-center justify-center flex-col gap-3 py-20">
              <div className="w-14 h-14 rounded-2xl flex items-center justify-center"
                style={{ background: T.surfaceAlt, border: `1px solid ${T.border}` }}>
                {(() => { const Icon = NAV[activo]?.icon; return Icon ? <Icon size={24} style={{ color: T.textFaint }} /> : null; })()}
              </div>
              <p className="text-[calc(12px+var(--fs-boost))] font-bold" style={{ color: T.textMuted }}>{NAV[activo]?.label}</p>
              <p className="text-[calc(11px+var(--fs-boost))]" style={{ color: T.textFaint }}>Módulo en desarrollo</p>
            </div>
          )}
          </Suspense>
        </div>
      </div>

      {/* Panel derecho solo en xl+ */}
      <PanelDerecho T={T} nombre={nombreCompleto} departamento={departamento} sucursal={sucursal}
        tickets={tickets} fotoUrl={usuario.foto_url}
        etiquetaRol="Activo" />
    </div>
  );
}

export default function AdminDashboard({ usuario = {}, onLogout, onUsuarioActualizado }) {
  return (
    <AdminDashboardInner usuario={usuario} onLogout={onLogout} onUsuarioActualizado={onUsuarioActualizado} />
  );
}

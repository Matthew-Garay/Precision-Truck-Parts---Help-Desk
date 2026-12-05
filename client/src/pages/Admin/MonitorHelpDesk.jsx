/**
 * MonitorHelpDesk.jsx — Página del Centro de Operaciones del help desk.
 *
 * Solo administradores y solo lectura. Esta página carga los datos, mantiene
 * el refresco en vivo (intervalo y socket) y compone los bloques visuales de
 * components/Monitor. La presentación vive en esos componentes.
 *
 * Endpoints: GET /api/monitor/sistema (telemetría y operación),
 *            GET /api/tickets/monitor (KPIs y SLA de 7 días),
 *            GET /api/solicitudes/pendientes (lista de insumos).
 *
 * @module client/pages/Admin/MonitorHelpDesk
 * @exports MonitorHelpDesk (default)
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { apiFetch } from "../../services/api-client.js";
import { useSocket } from "../../hooks/use-socket.js";
import { useTheme } from "../../context/theme-context.js";
import { getUsuario } from "../../utils/session.js";
import { FS } from "../../utils/tipografia.js";
import MonitorCabecera from "../../components/Monitor/MonitorCabecera.jsx";
import MonitorKpis from "../../components/Monitor/MonitorKpis.jsx";
import MonitorConexiones from "../../components/Monitor/MonitorConexiones.jsx";
import MonitorRecursos from "../../components/Monitor/MonitorRecursos.jsx";
import MonitorTelemetria from "../../components/Monitor/MonitorTelemetria.jsx";
import MonitorOperacion from "../../components/Monitor/MonitorOperacion.jsx";
import MonitorBitacora from "../../components/Monitor/MonitorBitacora.jsx";
import {
  EVENTOS_INC, EVENTOS_SOL, RESALTE_MS, ESTILOS_MONITOR, descargar, construirCsv,
  prioridadDe, saludGlobal,
} from "../../components/Monitor/monitor-utils.js";

/** GET JSON o error con el código HTTP. */
const pedir = (ruta) => apiFetch(ruta).then(r => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))));

/** Nombre de archivo de diagnóstico con fecha y hora local. */
const nombreDiagnostico = (ext) => `diagnostico-helpdesk-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-")}.${ext}`;

export default function MonitorHelpDesk() {
  const navigate = useNavigate();
  const usuario  = getUsuario();
  const { T, dark, toggleDark } = useTheme();
  const [mon, setMon]                     = useState(null);
  const [sistema, setSistema]             = useState(null);
  const [solicitudes, setSol]             = useState([]);
  const [errores, setErrores]             = useState({});
  const [ahora, setAhora]                 = useState(() => Date.now());
  const [resaltados, setResaltados]       = useState({});
  const [pantallaCompleta, setPC]         = useState(false);
  const [intervalo, setIntervalo]         = useState(30000);
  const [cargandoAhora, setCargandoAhora] = useState(false);
  const [filtroNivel, setFiltroNivel]     = useState("TODOS");
  const cargando = useRef(false);

  /** Carga las tres fuentes en paralelo; si una falla, las demás siguen. */
  const cargar = useCallback(async () => {
    if (cargando.current) return;
    cargando.current = true;
    setCargandoAhora(true);
    const nuevosErrores = {};
    const [rMon, rSis, rSol] = await Promise.allSettled([
      pedir("/api/tickets/monitor"),
      pedir("/api/monitor/sistema"),
      pedir("/api/solicitudes/pendientes?limit=200"),
    ]);
    if (rMon.status === "fulfilled") setMon(rMon.value); else nuevosErrores.tickets = rMon.reason?.message;
    if (rSis.status === "fulfilled") setSistema(rSis.value); else nuevosErrores.sistema = rSis.reason?.message;
    if (rSol.status === "fulfilled") setSol(Array.isArray(rSol.value?.data) ? rSol.value.data : []);
    else nuevosErrores.solicitudes = rSol.reason?.message;
    setErrores(nuevosErrores);
    setAhora(Date.now());
    cargando.current = false;
    setCargandoAhora(false);
  }, []);

  useEffect(() => { cargar(); }, [cargar]);
  useEffect(() => {
    if (!intervalo) return undefined;
    const id = setInterval(cargar, intervalo);
    return () => clearInterval(id);
  }, [cargar, intervalo]);
  useEffect(() => { const id = setInterval(() => setAhora(Date.now()), 15000); return () => clearInterval(id); }, []);

  /** Resalta una fila nueva durante RESALTE_MS. */
  const marcar = useCallback((clave) => {
    setResaltados(prev => ({ ...prev, [clave]: true }));
    setTimeout(() => setResaltados(prev => { const n = { ...prev }; delete n[clave]; return n; }), RESALTE_MS);
  }, []);

  useSocket(usuario?.id_empleado, ({ tipo, data }) => {
    if (EVENTOS_INC.includes(tipo) || EVENTOS_SOL.includes(tipo)) {
      if (tipo === "ticket:nuevo" && data?.id_ticket) marcar(`t${data.id_ticket}`);
      if (tipo === "solicitud:nueva" && data?.id_solicitud) marcar(`s${data.id_solicitud}`);
      cargar();
    }
  });

  useEffect(() => {
    const cambio = () => setPC(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", cambio);
    return () => document.removeEventListener("fullscreenchange", cambio);
  }, []);
  const alternarPantalla = () => {
    if (document.fullscreenElement) document.exitFullscreen?.();
    else document.documentElement.requestFullscreen?.();
  };

  const exportarJson = () => {
    if (!sistema) return;
    const payload = { generado_en: new Date().toISOString(), monitor_tickets: mon, sistema };
    descargar(nombreDiagnostico("json"), "application/json", JSON.stringify(payload, null, 2));
  };
  const exportarCsv = () => {
    if (!sistema) return;
    descargar(nombreDiagnostico("csv"), "text/csv;charset=utf-8", construirCsv(sistema));
  };

  /** Solicitudes: urgentes primero, luego las más antiguas. */
  const solOrd = useMemo(() => [...solicitudes].sort((a, b) =>
    prioridadDe(a.prioridad).rank - prioridadDe(b.prioridad).rank
    || String(a.fecha).localeCompare(String(b.fecha))), [solicitudes]);

  const r = mon?.resumen;
  const op = sistema?.operacion;
  const opError = sistema?.operacion?.error ?? (sistema && !op ? "respuesta incompleta del servidor" : null);
  const prios = mon?.prioridades ?? {};
  const urgentes = (prios.Urgente ?? 0) + solOrd.filter(s => s.prioridad === "Urgente").length;
  const salud = saludGlobal(sistema, r?.vencidos ?? 0);

  const hora = new Date(ahora).toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  const fechaTxt = new Date(ahora).toLocaleDateString("es-MX", { weekday: "long", day: "numeric", month: "long" });
  const actualizado = sistema
    ? new Date(sistema.generado_en).toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit", second: "2-digit" })
    : "—";

  return (
    <div className="mon-raiz" style={{ minHeight: "100vh", background: T.bg, color: T.text, fontFamily: "'Inter','Segoe UI',sans-serif", display: "flex", flexDirection: "column" }}>
      <style>{ESTILOS_MONITOR}</style>

      <MonitorCabecera
        T={T} dark={dark} toggleDark={toggleDark} sistema={sistema} salud={salud}
        urgentes={urgentes} parcial={Object.keys(errores).length > 0} hora={hora} fechaTxt={fechaTxt}
        intervalo={intervalo} onIntervalo={setIntervalo} cargando={cargandoAhora} onRefrescar={cargar}
        onJson={exportarJson} onCsv={exportarCsv} onPanel={() => navigate("/admin/dashboard")}
        pantallaCompleta={pantallaCompleta} onPantalla={alternarPantalla}
      />

      <main style={{ flex: 1, width: "100%", maxWidth: 1600, margin: "0 auto", boxSizing: "border-box", padding: "16px clamp(12px, 2vw, 28px) 28px", display: "flex", flexDirection: "column", gap: 14, minWidth: 0, fontSize: FS.cuerpo }}>
        <MonitorKpis T={T} mon={mon} op={op} />

        <div className="mon-infra">
          <MonitorConexiones T={T} sistema={sistema} />
          <MonitorRecursos T={T} sistema={sistema} />
          <MonitorTelemetria T={T} sistema={sistema} className="mon-completo" />
        </div>

        <MonitorOperacion
          T={T} mon={mon} sistema={sistema} solicitudes={solOrd} errores={errores}
          resaltados={resaltados} ahora={ahora} opError={opError}
        />

        <MonitorBitacora
          T={T} eventos={sistema?.eventos} alertas={sistema?.alertas_hoy}
          filtro={filtroNivel} onFiltro={setFiltroNivel} ahora={ahora}
        />

        <p style={{ margin: 0, fontSize: FS.etiqueta, color: T.textFaint, textAlign: "center", lineHeight: 1.5 }}>
          Actualizado {actualizado}{intervalo ? ` · se actualiza cada ${intervalo / 1000} s` : " · actualización manual"}
        </p>
      </main>
    </div>
  );
}

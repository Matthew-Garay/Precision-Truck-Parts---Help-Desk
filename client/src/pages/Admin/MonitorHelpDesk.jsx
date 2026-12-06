/**
 * MonitorHelpDesk.jsx — Monitor del servidor del HelpDesk (solo administradores).
 *
 * Carga el estado del servidor, el historial (1 h o 24 h) y el resumen de
 * tickets y solicitudes; mantiene el refresco en vivo (intervalo y socket) y
 * compone los bloques de components/Monitor. La presentación vive en ellos.
 *
 * Endpoints: GET /api/monitor/sistema, GET /api/monitor/historial?rango=,
 *            GET /api/tickets/monitor, GET /api/solicitudes/pendientes.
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
import MonitorBarra from "../../components/Monitor/MonitorBarra.jsx";
import MonitorSemaforo from "../../components/Monitor/MonitorSemaforo.jsx";
import MonitorActividad from "../../components/Monitor/MonitorActividad.jsx";
import MonitorEquipo from "../../components/Monitor/MonitorEquipo.jsx";
import MonitorAtencion from "../../components/Monitor/MonitorAtencion.jsx";
import MonitorRedSeguridad from "../../components/Monitor/MonitorRedSeguridad.jsx";
import MonitorOperacion from "../../components/Monitor/MonitorOperacion.jsx";
import MonitorBitacora from "../../components/Monitor/MonitorBitacora.jsx";
import {
  EVENTOS_INC, EVENTOS_SOL, RESALTE_MS, ESTILOS_MONITOR, descargar, construirCsv, prioridadDe,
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
  const [historial, setHistorial]         = useState([]);
  const [rango, setRango]                 = useState("24h");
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

  /** El historial cambia cada minuto: se pide aparte, cada 60 s y al cambiar el rango. */
  const cargarHistorial = useCallback(() => {
    pedir(`/api/monitor/historial?rango=${rango}`)
      .then(d => setHistorial(Array.isArray(d?.muestras) ? d.muestras : []))
      .catch(() => setErrores(e => ({ ...e, historial: "no se pudo cargar el historial" })));
  }, [rango]);

  useEffect(() => { cargar(); }, [cargar]);
  useEffect(() => {
    if (!intervalo) return undefined;
    const id = setInterval(cargar, intervalo);
    return () => clearInterval(id);
  }, [cargar, intervalo]);
  useEffect(() => {
    cargarHistorial();
    const id = setInterval(cargarHistorial, 60000);
    return () => clearInterval(id);
  }, [cargarHistorial]);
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
    const payload = { generado_en: new Date().toISOString(), monitor_tickets: mon, sistema, historial: { rango, muestras: historial } };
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

  const opError = sistema?.operacion?.error ?? null;
  const hora = new Date(ahora).toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  const actualizado = sistema
    ? new Date(sistema.generado_en).toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit", second: "2-digit" })
    : "—";

  return (
    <div className="mon-raiz" style={{ minHeight: "100vh", background: T.bg, color: T.text, fontFamily: "'Inter','Segoe UI',sans-serif", display: "flex", flexDirection: "column" }}>
      <style>{ESTILOS_MONITOR}</style>

      <MonitorBarra
        T={T} dark={dark} toggleDark={toggleDark} sistema={sistema} hora={hora}
        intervalo={intervalo} onIntervalo={setIntervalo} cargando={cargandoAhora} onRefrescar={cargar}
        onJson={exportarJson} onCsv={exportarCsv} onPanel={() => navigate("/admin/dashboard")}
        pantallaCompleta={pantallaCompleta} onPantalla={alternarPantalla} parcial={Object.keys(errores).length > 0}
      />
      <MonitorSemaforo T={T} sistema={sistema} />

      {errores.sistema && !sistema && (
        <p role="alert" style={{ margin: "14px clamp(12px, 2vw, 24px) 0", padding: "10px 12px", borderRadius: 8, background: "#fee2e2", color: "#991b1b", fontSize: FS.cuerpo }}>
          No se pudo leer el estado del servidor ({errores.sistema}). Se vuelve a intentar en la siguiente actualización.
        </p>
      )}

      <main className="mon-cuerpo" style={{ flex: 1, width: "100%", maxWidth: 1680, margin: "0 auto", boxSizing: "border-box", padding: "14px clamp(12px, 2vw, 24px) 24px", fontSize: FS.cuerpo }}>
        <div className="mon-col">
          <MonitorActividad T={T} sistema={sistema} historial={historial} rango={rango} onRango={setRango} />
          <MonitorEquipo T={T} sistema={sistema} historial={historial} />
          <MonitorOperacion
            T={T} mon={mon} sistema={sistema} solicitudes={solOrd} errores={errores}
            resaltados={resaltados} ahora={ahora} opError={opError}
          />
        </div>

        <aside className="mon-col mon-lateral" aria-label="Alertas y bitácora">
          <MonitorAtencion T={T} alertas={sistema?.alertas} />
          <MonitorRedSeguridad T={T} sistema={sistema} />
          <MonitorBitacora
            T={T} eventos={sistema?.eventos} alertas={sistema?.alertas_hoy}
            filtro={filtroNivel} onFiltro={setFiltroNivel} ahora={ahora}
          />
          <p style={{ margin: 0, fontSize: FS.etiqueta, color: T.textFaint, textAlign: "center", lineHeight: 1.5 }}>
            Actualizado {actualizado}{intervalo ? ` · cada ${intervalo / 1000} s` : " · actualización manual"}
          </p>
        </aside>
      </main>
    </div>
  );
}

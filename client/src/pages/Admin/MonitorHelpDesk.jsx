/**
 * MonitorHelpDesk.jsx — Centro de observabilidad y operación del help desk.
 *
 * Solo administradores. Solo lectura: no hay formularios de edición.
 *
 *   Cabecera:   salud global (Operativo / Degradado / Crítico), reloj, auto-refresco
 *               (pausado, 5, 15 o 30 s), refresco manual, exportar JSON/CSV, pantalla completa.
 *   Fila 1:     KPIs de tickets, SLA de 7 y 30 días, MTTR y solicitudes de insumos.
 *   Fila 2:     servicios y conexiones (con latencia) · recursos del equipo, red,
 *               proceso Node, base de datos, Socket.IO, correo, HTTP y almacenamiento.
 *   Fila 3:     incidencias abiertas, carga por técnico, solicitudes de insumos,
 *               prioridad, sucursal, departamento, conectados y bitácora de eventos.
 *
 * Endpoints: GET /api/monitor/sistema (telemetría) · GET /api/tickets/monitor (KPIs)
 *            GET /api/solicitudes/pendientes (lista) · socket de tickets y solicitudes.
 *
 * @module client/pages/Admin/MonitorHelpDesk
 * @exports MonitorHelpDesk (default)
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Maximize2, Minimize2, ArrowLeft, Moon, Sun, Download, RefreshCw } from "lucide-react";
import { apiFetch } from "../../services/api-client.js";
import { useSocket } from "../../hooks/use-socket.js";
import { useTheme } from "../../context/theme-context.js";
import { getUsuario } from "../../utils/session.js";
import Card from "../../components/Card.jsx";
import { FS } from "../../utils/tipografia.js";

const SLA_MIN    = 2880; // 48 h
const AVISO_MIN  = 2790; // 46.5 h
const RESALTE_MS = 20 * 1000;
const INTERVALOS = [
  { valor: 0,     etiqueta: "Manual" },
  { valor: 10000, etiqueta: "10 s" },
  { valor: 30000, etiqueta: "30 s" },
  { valor: 60000, etiqueta: "60 s" },
];
const EVENTOS_INC = ["ticket:nuevo", "ticket:actualizado", "ticket:en_atencion", "ticket:confirmado", "ticket:cancelado", "ticket:sla_warning"];
const EVENTOS_SOL = ["solicitud:nueva", "solicitud:actualizada"];

const OK     = "#16a34a";
const AVISO  = "#d97706";
const ERROR  = "#dc2626";
const NEUTRO = "#64748B";
const AZUL   = "#2563eb";
const MORADO = "#7c3aed";

const PRIORIDAD = {
  Urgente: { rank: 0, color: "#dc2626" },
  Alta:    { rank: 1, color: "#ea580c" },
  Media:   { rank: 2, color: "#ca8a04" },
  Baja:    { rank: 3, color: "#16a34a" },
};
const prioridadDe = (p) => PRIORIDAD[p] ?? PRIORIDAD.Media;

const COLOR_NIVEL = { ERROR: ERROR, WARN: AVISO, INFO: AZUL };

/** Semáforo de uso: verde < 70 %, ámbar < 85 %, rojo ≥ 85 %. */
const colorUso = (p) => (p == null ? NEUTRO : p >= 85 ? ERROR : p >= 70 ? AVISO : OK);
/** Semáforo de latencia en ms. */
const colorLatencia = (ms) => (ms == null ? NEUTRO : ms < 200 ? OK : ms < 500 ? AVISO : ERROR);

const aMs = (fecha) => {
  if (!fecha) return NaN;
  const s = String(fecha);
  return new Date(/^\d{4}-\d{2}-\d{2} /.test(s) ? s.replace(" ", "T") : fecha).getTime();
};

/** Estado SLA a partir de los minutos abiertos. */
function estadoSlaMin(min) {
  if (min > SLA_MIN) return "vencido";
  if (min >= AVISO_MIN) return "por_vencer";
  return "normal";
}
const COLOR_SLA = { vencido: ERROR, por_vencer: AVISO, normal: OK };

/** "hace 2 h 15 min" a partir de una fecha. */
function hace(fecha, ahora) {
  const t = aMs(fecha);
  if (Number.isNaN(t)) return "";
  const min = Math.max(0, Math.floor((ahora - t) / 60000));
  if (min < 60) return `hace ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `hace ${h} h ${min % 60} min`;
  return `hace ${Math.floor(h / 24)} d ${h % 24} h`;
}

/** Segundos → "3 d 4 h" / "2 h 5 min" / "9 min". */
function duracion(s) {
  if (s == null) return "—";
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  if (d > 0) return `${d} d ${h} h`;
  if (h > 0) return `${h} h ${m} min`;
  return `${m} min`;
}

/** Cumplimiento SLA: verde ≥ 90 %, ámbar ≥ 75 %, rojo debajo. */
const colorCumplimiento = (p) => (p == null ? NEUTRO : p >= 90 ? OK : p >= 75 ? AVISO : ERROR);

/** Salud global a partir de servicios, base de datos y SLA vencidos. */
function saludGlobal(sistema, vencidos) {
  const srv = sistema?.servicios ?? [];
  const db = srv.find(s => s.clave === "base_datos");
  if (db?.estado === "error") return { nivel: "Crítico", color: ERROR };
  const fallas = srv.filter(s => s.estado === "error").length;
  const disco = sistema?.recursos?.disco?.usado_pct ?? 0;
  if (fallas > 0 || vencidos > 0 || disco >= 90) return { nivel: "Degradado", color: AVISO };
  return { nivel: "Operativo", color: OK };
}

/** Pastilla de estado con punto de color. */
function Pastilla({ color, children }) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 6, background: `${color}1f`, color, fontWeight: 700, fontSize: FS.secundario, padding: "3px 10px", borderRadius: 999, whiteSpace: "nowrap" }}>
      <span style={{ width: 7, height: 7, borderRadius: "50%", background: color }} />
      {children}
    </span>
  );
}

/** Tarjeta KPI con franja superior de color y subtítulo. */
function Indicador({ T, titulo, valor, color, sub, alerta }) {
  return (
    <Card T={T} style={{ flex: "1 1 160px", minWidth: 0, borderTop: `3px solid ${color}`, background: alerta ? `${color}12` : T.surface }}>
      <div style={{ padding: "14px 16px" }}>
        <p style={{ margin: 0, fontSize: FS.etiqueta, fontWeight: 700, color: T.textMuted, textTransform: "uppercase", letterSpacing: "0.05em" }}>{titulo}</p>
        <p style={{ margin: "6px 0 0", fontSize: FS.kpi, fontWeight: 800, lineHeight: 1.05, color, fontVariantNumeric: "tabular-nums" }}>{valor}</p>
        {sub && <p style={{ margin: "5px 0 0", fontSize: FS.secundario, color: T.textMuted }}>{sub}</p>}
      </div>
    </Card>
  );
}

/** Contenedor con cabecera, contador y contenido. Si no hay contenido muestra el mensaje indicado. */
function Panel({ T, titulo, total, vacio, error, children, style }) {
  return (
    <Card T={T} style={{ display: "flex", flexDirection: "column", minWidth: 0, minHeight: 0, ...style }}>
      <Card.Header T={T} title={titulo} actions={total != null && (
        <span style={{ background: T.orange, color: "#fff", fontWeight: 800, fontSize: FS.enfasis, padding: "1px 10px", borderRadius: 999 }}>{total}</span>
      )} />
      <div style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: 12, display: "flex", flexDirection: "column", gap: 8 }}>
        {error
          ? <p role="alert" style={{ margin: "14px 0", textAlign: "center", fontSize: FS.cuerpo, color: ERROR }}>No disponible: {error}</p>
          : (children ?? <p style={{ margin: "18px 0", textAlign: "center", fontSize: FS.cuerpo, color: T.textMuted }}>{vacio}</p>)}
      </div>
    </Card>
  );
}

/** Barra horizontal con etiqueta y valor. */
function Barra({ T, etiqueta, valor, max, color, extra = "" }) {
  const pct = max > 0 ? Math.min(100, Math.max(valor > 0 ? 4 : 0, Math.round((valor / max) * 100))) : 0;
  return (
    <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) auto", gap: "4px 10px", alignItems: "center" }}>
      <span style={{ fontSize: FS.cuerpo, fontWeight: 600, color: T.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{etiqueta}</span>
      <span style={{ fontSize: FS.cuerpo, fontWeight: 800, color, fontVariantNumeric: "tabular-nums" }}>{valor}{extra}</span>
      <div style={{ gridColumn: "1 / -1", height: 6, borderRadius: 999, background: T.surfaceAlt, overflow: "hidden" }}>
        <div style={{ width: `${pct}%`, height: "100%", background: color, borderRadius: 999, transition: "width .6s" }} />
      </div>
    </div>
  );
}

/** Fila de un servicio con estado y latencia. */
function FilaServicio({ T, s }) {
  const color = s.estado === "ok" ? OK : s.estado === "desactivado" ? NEUTRO : ERROR;
  const texto = s.estado === "ok" ? "Operativo" : s.estado === "desactivado" ? "Desactivado" : "Con falla";
  return (
    <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) auto", gap: "2px 12px", padding: "10px 12px", borderRadius: 10, background: T.surfaceAlt, borderLeft: `4px solid ${color}` }}>
      <div style={{ minWidth: 0 }}>
        <p style={{ margin: 0, fontSize: FS.subtitulo, fontWeight: 700, color: T.text }}>{s.nombre}</p>
        <p style={{ margin: "2px 0 0", fontSize: FS.secundario, color: s.estado === "error" ? ERROR : T.textMuted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{s.detalle}</p>
      </div>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 4 }}>
        <Pastilla color={color}>{texto}</Pastilla>
        {s.estado !== "desactivado" && <Pastilla color={colorLatencia(s.ms)}>{s.ms} ms</Pastilla>}
      </div>
    </div>
  );
}

/** Dato simple "etiqueta: valor" para los bloques de recursos. */
function Dato({ T, etiqueta, valor }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", gap: 10, fontSize: FS.secundario, padding: "4px 0", borderBottom: `1px dashed ${T.border}` }}>
      <span style={{ color: T.textMuted }}>{etiqueta}</span>
      <span style={{ color: T.text, fontWeight: 700, fontVariantNumeric: "tabular-nums", textAlign: "right", minWidth: 0, overflowWrap: "anywhere" }}>{valor}</span>
    </div>
  );
}

function FilaIncidencia({ T, t, resaltado }) {
  const sla = estadoSlaMin(t.minutos_abierto);
  const p = prioridadDe(t.prioridad);
  return (
    <tr style={{ background: resaltado ? `${T.orange}1f` : "transparent", borderTop: `1px solid ${T.border}` }}>
      <td style={{ padding: "9px 10px", borderLeft: `4px solid ${COLOR_SLA[sla]}` }}>
        <span style={{ fontFamily: "'JetBrains Mono','Courier New',monospace", fontWeight: 700, fontSize: FS.secundario, color: T.text }}>{t.folio_ticket}</span>
      </td>
      <td style={{ padding: "9px 10px", fontSize: FS.secundario, color: T.text, maxWidth: 260, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{t.titulo || "Sin título"}</td>
      <td style={{ padding: "9px 10px", fontSize: FS.secundario, color: T.textMuted, whiteSpace: "nowrap" }}>{t.solicitante}</td>
      <td style={{ padding: "9px 10px" }}><Pastilla color={p.color}>{t.prioridad}</Pastilla></td>
      <td style={{ padding: "9px 10px", fontSize: FS.secundario, color: t.tecnico ? T.text : T.textFaint, whiteSpace: "nowrap" }}>{t.tecnico || "Sin asignar"}</td>
      <td style={{ padding: "9px 10px", fontSize: FS.secundario, color: T.textMuted, whiteSpace: "nowrap" }}>{duracion(t.minutos_abierto * 60)}</td>
      <td style={{ padding: "9px 10px" }}>{sla !== "normal" && <Pastilla color={COLOR_SLA[sla]}>{sla === "vencido" ? "SLA vencido" : "Por vencer"}</Pastilla>}</td>
    </tr>
  );
}

function FilaSolicitud({ T, s, ahora, resaltado }) {
  const p = prioridadDe(s.prioridad);
  return (
    <div style={{
      display: "grid", gridTemplateColumns: "auto minmax(0,1fr) auto", gap: 12, alignItems: "center",
      padding: "10px 12px", borderRadius: 10,
      background: resaltado ? `${T.orange}1f` : T.surfaceAlt,
      border: `1px solid ${resaltado ? T.orange : T.border}`,
      borderLeft: `5px solid ${p.color}`,
    }}>
      <div style={{ display: "flex", flexDirection: "column", gap: 5, alignItems: "flex-start", minWidth: 110 }}>
        <span style={{ fontFamily: "'JetBrains Mono','Courier New',monospace", fontWeight: 700, fontSize: FS.enfasis, color: T.text }}>{s.folio_solicitud}</span>
        <Pastilla color={p.color}>{s.prioridad || "Media"}</Pastilla>
      </div>
      <div style={{ minWidth: 0 }}>
        <p style={{ margin: 0, fontWeight: 700, fontSize: FS.cuerpo, color: T.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{s.nombre_empleado || "Solicitud"}</p>
        <p style={{ margin: "2px 0 0", fontSize: FS.secundario, color: T.textMuted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {[s.total_insumos ? `${s.total_insumos} insumo${s.total_insumos !== 1 ? "s" : ""}` : "", s.insumos_nombres, s.nombre_sucursal].filter(Boolean).join(" · ")}
        </p>
      </div>
      <span style={{ fontSize: FS.secundario, color: T.textFaint, whiteSpace: "nowrap" }}>{hace(s.fecha, ahora)}</span>
    </div>
  );
}

/** Descarga un texto como archivo. */
function descargar(nombre, tipo, contenido) {
  const blob = new Blob([contenido], { type: tipo });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nombre;
  a.click();
  URL.revokeObjectURL(url);
}

const celdaCsv = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;

/** CSV con secciones: servicios, incidencias abiertas y eventos recientes. */
function construirCsv(sistema) {
  const filas = [];
  filas.push(["SERVICIOS"]);
  filas.push(["servicio", "estado", "latencia_ms", "detalle"]);
  (sistema.servicios ?? []).forEach(s => filas.push([s.nombre, s.estado, s.ms, s.detalle]));
  filas.push([]);
  filas.push(["INCIDENCIAS ABIERTAS"]);
  filas.push(["folio", "titulo", "prioridad", "solicitante", "tecnico", "minutos_abiertos"]);
  (sistema.operacion?.incidencias_abiertas ?? []).forEach(t =>
    filas.push([t.folio_ticket, t.titulo, t.prioridad, t.solicitante, t.tecnico ?? "Sin asignar", t.minutos_abierto]));
  filas.push([]);
  filas.push(["EVENTOS"]);
  filas.push(["fecha", "nivel", "modulo", "mensaje"]);
  (sistema.eventos ?? []).forEach(e => filas.push([e.fecha, e.nivel, e.modulo, e.mensaje]));
  return "﻿" + filas.map(f => f.map(celdaCsv).join(",")).join("\r\n");
}

export default function MonitorHelpDesk() {
  const navigate = useNavigate();
  const usuario  = getUsuario();
  const { T, dark, toggleDark } = useTheme();
  const [mon, setMon]               = useState(null);
  const [sistema, setSistema]       = useState(null);
  const [solicitudes, setSol]       = useState([]);
  const [errores, setErrores]       = useState({});
  const [ahora, setAhora]           = useState(() => Date.now());
  const [resaltados, setResaltados] = useState({});
  const [pantallaCompleta, setPC]   = useState(false);
  const [intervalo, setIntervalo]   = useState(30000);
  const [cargandoAhora, setCargandoAhora] = useState(false);
  const [filtroNivel, setFiltroNivel]     = useState("TODOS");
  const cargando = useRef(false);

  const cargar = useCallback(async () => {
    if (cargando.current) return;
    cargando.current = true;
    setCargandoAhora(true);
    const nuevosErrores = {};
    const [rMon, rSis, rSol] = await Promise.allSettled([
      apiFetch("/api/tickets/monitor").then(r => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`)))),
      apiFetch("/api/monitor/sistema").then(r => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`)))),
      apiFetch("/api/solicitudes/pendientes?limit=200").then(r => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`)))),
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
    descargar(`diagnostico-helpdesk-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-")}.json`, "application/json", JSON.stringify(payload, null, 2));
  };
  const exportarCsv = () => {
    if (!sistema) return;
    descargar(`diagnostico-helpdesk-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-")}.csv`, "text/csv;charset=utf-8", construirCsv(sistema));
  };

  const solOrd = useMemo(() => [...solicitudes].sort((a, b) =>
    prioridadDe(a.prioridad).rank - prioridadDe(b.prioridad).rank
    || String(a.fecha).localeCompare(String(b.fecha))), [solicitudes]);

  const r = mon?.resumen;
  const sla = mon?.sla;
  const op = sistema?.operacion;
  const opError = sistema?.operacion?.error ?? (sistema && !op ? "respuesta incompleta del servidor" : null);
  const incidencias = op?.incidencias_abiertas ?? [];
  const carga = op?.carga_tecnicos ?? [];
  const cargaMax = Math.max(1, ...carga.map(c => c.activos));
  const porSucursal = op?.por_sucursal ?? [];
  const porDepto = op?.por_departamento ?? [];
  const sucMax = Math.max(1, ...porSucursal.map(c => c.total));
  const deptoMax = Math.max(1, ...porDepto.map(c => c.total));
  const prios = mon?.prioridades ?? {};
  const pMax = Math.max(1, ...Object.values(prios));
  const urgentesTotal = (prios.Urgente ?? 0) + solOrd.filter(s => s.prioridad === "Urgente").length;
  const vencidosTotal = (r?.vencidos ?? 0);
  const salud = saludGlobal(sistema, vencidosTotal);
  const eventos = (sistema?.eventos ?? []).filter(e => filtroNivel === "TODOS" || e.nivel === filtroNivel);
  const recursos = sistema?.recursos;
  const recursosError = recursos?.error;
  const db = sistema?.db;
  const sockets = sistema?.sockets;
  const storage = sistema?.storage;
  const http = sistema?.http;
  const correo = sistema?.correo;
  const host = sistema?.host;

  const hora = new Date(ahora).toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  const fechaTxt = new Date(ahora).toLocaleDateString("es-MX", { weekday: "long", day: "numeric", month: "long" });

  const botonIcono = { width: 34, height: 34, display: "flex", alignItems: "center", justifyContent: "center", borderRadius: 10, border: `1px solid ${T.border}`, background: T.surfaceAlt, color: T.textMuted, cursor: "pointer" };
  const selector = { height: 34, borderRadius: 10, border: `1px solid ${T.border}`, background: T.surfaceAlt, color: T.text, fontSize: FS.secundario, fontWeight: 600, padding: "0 10px", cursor: "pointer" };

  return (
    <div style={{ minHeight: "100vh", background: T.bg, color: T.text, fontFamily: "'Inter','Segoe UI',sans-serif", display: "flex", flexDirection: "column" }}>

      {/* Cabecera */}
      <header style={{ background: T.surface, borderBottom: `1px solid ${T.border}`, padding: "12px 20px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 14, flexWrap: "wrap", boxShadow: "0 1px 4px rgba(0,0,0,0.05)" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0, flexWrap: "wrap" }}>
          <div style={{ width: 3, height: 36, borderRadius: 999, background: `linear-gradient(180deg,${T.orange},#ffb347)` }} />
          <div style={{ minWidth: 0 }}>
            <h1 style={{ margin: 0, fontSize: FS.titulo, fontWeight: 800, letterSpacing: "-0.01em" }}>Monitor HelpDesk</h1>
            <p style={{ margin: "1px 0 0", fontSize: FS.secundario, color: T.textMuted, textTransform: "capitalize" }}>Centro de operaciones · {fechaTxt}</p>
          </div>
          {sistema && <Pastilla color={salud.color}>Sistema {salud.nivel}</Pastilla>}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          {urgentesTotal > 0 && <Pastilla color={ERROR}>{urgentesTotal} urgente{urgentesTotal !== 1 ? "s" : ""}</Pastilla>}
          {Object.keys(errores).length > 0 && <Pastilla color={AVISO}>Datos parciales</Pastilla>}
          <span style={{ fontSize: FS.subtitulo, fontWeight: 800, fontVariantNumeric: "tabular-nums", padding: "0 4px" }}>{hora}</span>
          <select aria-label="Actualización automática" value={intervalo} onChange={(e) => setIntervalo(Number(e.target.value))} style={selector}>
            {INTERVALOS.map(i => <option key={i.valor} value={i.valor}>{i.etiqueta}</option>)}
          </select>
          <button type="button" onClick={cargar} aria-label="Actualizar ahora" title="Actualizar ahora" style={botonIcono}>
            <RefreshCw size={16} style={{ animation: cargandoAhora ? "spin 0.9s linear infinite" : "none" }} />
          </button>
          <button type="button" onClick={exportarJson} disabled={!sistema} aria-label="Exportar diagnóstico JSON" title="Exportar JSON" style={{ ...botonIcono, opacity: sistema ? 1 : 0.5 }}>
            <Download size={16} />
          </button>
          <button type="button" onClick={exportarCsv} disabled={!sistema} aria-label="Exportar diagnóstico CSV" title="Exportar CSV"
            style={{ ...botonIcono, width: "auto", padding: "0 10px", fontSize: FS.secundario, fontWeight: 700, color: T.text, opacity: sistema ? 1 : 0.5 }}>CSV</button>
          <button type="button" onClick={() => navigate("/admin/dashboard")} aria-label="Volver al panel"
            style={{ ...botonIcono, width: "auto", padding: "0 12px", gap: 6, fontSize: FS.enfasis, fontWeight: 600, color: T.text }}>
            <ArrowLeft size={16} /> Panel
          </button>
          <button type="button" onClick={() => toggleDark(!dark)} aria-label={dark ? "Cambiar a modo claro" : "Cambiar a modo oscuro"} style={botonIcono}>
            {dark ? <Sun size={16} /> : <Moon size={16} />}
          </button>
          <button type="button" onClick={alternarPantalla} aria-label={pantallaCompleta ? "Salir de pantalla completa" : "Pantalla completa"} style={botonIcono}>
            {pantallaCompleta ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
          </button>
        </div>
      </header>

      <main style={{ flex: 1, width: "100%", maxWidth: 1600, margin: "0 auto", boxSizing: "border-box", padding: "16px clamp(12px, 2vw, 32px) 28px", display: "flex", flexDirection: "column", gap: 14, minWidth: 0 }}>

        {/* Fila 1: KPIs */}
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
          <Indicador T={T} titulo="Sin asignar" valor={r?.sin_asignar ?? "—"} color={r?.sin_asignar > 0 ? T.orange : T.text} alerta={r?.sin_asignar > 0} sub="Esperando técnico" />
          <Indicador T={T} titulo="En progreso" valor={r?.en_progreso ?? "—"} color={AZUL} sub="Con técnico asignado" />
          <Indicador T={T} titulo="Por vencer SLA" valor={r?.por_vencer ?? "—"} color={r?.por_vencer > 0 ? AVISO : T.text} alerta={r?.por_vencer > 0} sub="Entre 46.5 h y 48 h" />
          <Indicador T={T} titulo="SLA vencido" valor={r?.vencidos ?? "—"} color={r?.vencidos > 0 ? ERROR : T.text} alerta={r?.vencidos > 0} sub="Más de 48 h abiertos" />
          <Indicador T={T} titulo="Nuevos / cerrados hoy" valor={r ? `${r.nuevos_hoy} / ${r.cerrados_hoy}` : "—"} color={MORADO} sub="Tickets del día" />
          <Indicador T={T} titulo="Cumplimiento 7 días"
            valor={sla?.porcentaje != null ? `${sla.porcentaje}%` : "—"}
            color={colorCumplimiento(sla?.porcentaje)}
            sub={`${sla?.dentro ?? 0} de ${sla?.cerrados ?? 0} · MTTR ${mon?.mttr_horas != null ? `${mon.mttr_horas} h` : "—"}`} />
          <Indicador T={T} titulo="Cumplimiento 30 días"
            valor={op?.sla_30d?.porcentaje != null ? `${op.sla_30d.porcentaje}%` : (op ? "—" : "…")}
            color={colorCumplimiento(op?.sla_30d?.porcentaje)}
            sub={op?.sla_30d ? `${op.sla_30d.dentro} de ${op.sla_30d.cerrados} dentro de SLA` : (opError ? "No disponible" : "Calculando")} />
          <Indicador T={T} titulo="Insumos" valor={op?.solicitudes ? `${op.solicitudes.pendientes} pend.` : "—"} color={op?.solicitudes?.criticas > 0 ? ERROR : AZUL}
            alerta={op?.solicitudes?.criticas > 0}
            sub={op?.solicitudes ? `${op.solicitudes.criticas} críticas · ${op.solicitudes.entregadas_hoy} entregadas hoy` : "Solicitudes de insumos"} />
        </div>

        {/* Fila 2: servicios y recursos */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 420px), 1fr))", gap: 14, alignItems: "start" }}>
          <Panel T={T} titulo="Conexiones del sistema"
            total={sistema?.servicios ? `${sistema.servicios.filter(s => s.estado === "ok").length}/${sistema.servicios.length}` : null}
            error={!sistema && errores.sistema} vacio="Cargando…">
            {sistema?.servicios?.map(s => <FilaServicio key={s.clave} T={T} s={s} />)}
          </Panel>

          <Panel T={T} titulo="Recursos del equipo" error={recursosError || (!sistema && errores.sistema)} vacio="Cargando…">
            {recursos && !recursosError && (
              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                <Barra T={T} etiqueta={`CPU · ${recursos.cpus} núcleos`} valor={recursos.cpu_pct ?? 0} max={100} color={colorUso(recursos.cpu_pct)} extra={recursos.cpu_pct == null ? " —" : "%"} />
                <Barra T={T} etiqueta={`RAM · ${recursos.ram.total_gb} GB`} valor={recursos.ram.usada_pct} max={100} color={colorUso(recursos.ram.usada_pct)} extra="%" />
                <Barra T={T} etiqueta={`Disco · ${recursos.disco.libre_gb} GB libres de ${recursos.disco.total_gb}`} valor={recursos.disco.usado_pct ?? 0} max={100} color={colorUso(recursos.disco.usado_pct)} extra="%" />
                {recursos.disco_proyecto && (
                  <Barra T={T} etiqueta={`Disco del proyecto · ${recursos.disco_proyecto.libre_gb} GB libres de ${recursos.disco_proyecto.total_gb}`} valor={recursos.disco_proyecto.usado_pct ?? 0} max={100} color={colorUso(recursos.disco_proyecto.usado_pct)} extra="%" />
                )}
                {sistema.servidor && (
                  <Barra T={T} etiqueta={`Node · heap ${sistema.servidor.memoria.heap_usado_mb} / ${sistema.servidor.memoria.heap_total_mb} MB`}
                    valor={Math.round((sistema.servidor.memoria.heap_usado_mb / Math.max(1, sistema.servidor.memoria.heap_total_mb)) * 100)} max={100} color={colorUso(Math.round((sistema.servidor.memoria.heap_usado_mb / Math.max(1, sistema.servidor.memoria.heap_total_mb)) * 100))} extra="%" />
                )}
                <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                  <Dato T={T} etiqueta="Sistema" valor={recursos.sistema} />
                  <Dato T={T} etiqueta="Equipo encendido" valor={duracion(recursos.uptime_equipo_s)} />
                  <Dato T={T} etiqueta="Servidor activo" valor={duracion(sistema.servidor.uptime_s)} />
                  <Dato T={T} etiqueta="Node / entorno" valor={`${sistema.servidor.node} · ${sistema.servidor.entorno}`} />
                  {host && <Dato T={T} etiqueta="Host" valor={host.hostname} />}
                  {host && <Dato T={T} etiqueta="CPU" valor={host.cpu_mhz ? `${host.cpu_modelo} · ${host.cpu_mhz} MHz` : host.cpu_modelo} />}
                  {sistema.servidor?.memoria && <Dato T={T} etiqueta="Memoria del proceso Node" valor={`RSS ${sistema.servidor.memoria.rss_mb} MB · externa ${sistema.servidor.memoria.externa_mb} MB`} />}
                  {host && <Dato T={T} etiqueta="Zona horaria" valor={host.zona_horaria} />}
                  {host && <Dato T={T} etiqueta="Carga promedio" valor={host.load_average ? host.load_average.join(" · ") : "No disponible en Windows"} />}
                  {host && <Dato T={T} etiqueta="URL en red local" valor={host.url_red} />}
                </div>
                {recursos.red.length > 0 && (
                  <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                    <span style={{ fontSize: FS.etiqueta, fontWeight: 700, color: T.textMuted, textTransform: "uppercase", letterSpacing: "0.05em" }}>Interfaces de red</span>
                    {recursos.red.map(i => (
                      <span key={i.nombre} style={{ fontSize: FS.secundario, color: T.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {i.nombre}{i.ipv4 ? ` · ${i.ipv4}` : ""}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}
          </Panel>

          <Panel T={T} titulo="Base de datos y tiempo real" error={db?.error && `Base de datos: ${db.error}`} vacio="Cargando…">
            {db && !db.error && (
              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                <Barra T={T} etiqueta={`Conexiones del pool · ${db.activas ?? "?"} de ${db.limite ?? "?"}`} valor={db.activas ?? 0} max={db.limite || 1} color={colorUso(db.limite ? Math.round(((db.activas ?? 0) / db.limite) * 100) : null)} />
                <Dato T={T} etiqueta="Tamaño de la base" valor={`${db.tamano_mb} MB`} />
                <Dato T={T} etiqueta="Tablas" valor={db.tablas} />
              </div>
            )}
            {sockets && !sockets.error && (
              <div style={{ display: "flex", flexDirection: "column", gap: 2, marginTop: 8 }}>
                <Dato T={T} etiqueta="Clientes conectados" valor={sockets.clientes} />
                <Dato T={T} etiqueta="Administradores / usuarios" valor={`${sockets.administradores} / ${sockets.usuarios}`} />
                <Dato T={T} etiqueta="Salas activas" valor={sockets.salas_activas} />
              </div>
            )}
            {sockets?.error && <p style={{ margin: 0, fontSize: FS.secundario, color: ERROR }}>Tiempo real: {sockets.error}</p>}
          </Panel>

          <Panel T={T} titulo="Tráfico, correo y almacenamiento" error={http?.error && `HTTP: ${http.error}`} vacio="Cargando…">
            {http && !http.error && (
              <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                <Dato T={T} etiqueta="Peticiones desde el arranque" valor={http.total} />
                <Dato T={T} etiqueta="Errores 4xx" valor={http.errores_4xx} />
                <Dato T={T} etiqueta="Errores 5xx" valor={http.errores_5xx} />
                <Dato T={T} etiqueta="Tiempo promedio" valor={http.tiempo_promedio_ms != null ? `${http.tiempo_promedio_ms} ms` : "Sin peticiones aún"} />
                <Dato T={T} etiqueta="Última respuesta" valor={http.ultima_respuesta_ms != null ? `${http.ultima_respuesta_ms} ms` : "Sin peticiones aún"} />
              </div>
            )}
            {correo && !correo.error && (
              <div style={{ display: "flex", flexDirection: "column", gap: 2, marginTop: 8 }}>
                <Dato T={T} etiqueta="Correos enviados hoy" valor={correo.enviados_hoy} />
                <Dato T={T} etiqueta="Correos fallidos hoy" valor={correo.fallidos_hoy} />
              </div>
            )}
            {storage && !storage.error && (
              <div style={{ display: "flex", flexDirection: "column", gap: 2, marginTop: 8 }}>
                <Dato T={T} etiqueta="Archivos en storage/" valor={`${storage.archivos.toLocaleString("es-MX")}${storage.truncado ? "+" : ""}`} />
                <Dato T={T} etiqueta="Peso de storage/" valor={`${storage.peso_mb} MB`} />
                <Dato T={T} etiqueta="Escritura" valor={storage.escribible ? "Permitida" : "Sin permiso"} />
              </div>
            )}
          </Panel>
        </div>

        {/* Fila 3: operación */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 340px), 1fr))", gap: 14, alignItems: "start" }}>
          <div style={{ gridColumn: "span 2", minWidth: 0 }}>
            <Panel T={T} titulo="Incidencias abiertas" total={incidencias.length} error={opError && `operación: ${opError}`} vacio="No hay incidencias abiertas en este momento">
              {incidencias.length > 0 && (
                <div style={{ overflowX: "auto" }}>
                  <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 640 }}>
                    <thead>
                      <tr style={{ textAlign: "left", fontSize: FS.etiqueta, color: T.textMuted, textTransform: "uppercase", letterSpacing: "0.05em" }}>
                        <th style={{ padding: "8px 10px" }}>Folio</th>
                        <th style={{ padding: "8px 10px" }}>Título</th>
                        <th style={{ padding: "8px 10px" }}>Solicitante</th>
                        <th style={{ padding: "8px 10px" }}>Prioridad</th>
                        <th style={{ padding: "8px 10px" }}>Técnico</th>
                        <th style={{ padding: "8px 10px" }}>Abierto</th>
                        <th style={{ padding: "8px 10px" }}>SLA</th>
                      </tr>
                    </thead>
                    <tbody>
                      {incidencias.map(t => <FilaIncidencia key={t.id_ticket} T={T} t={t} resaltado={Boolean(resaltados[`t${t.id_ticket}`])} />)}
                    </tbody>
                  </table>
                </div>
              )}
            </Panel>
          </div>

          <Panel T={T} titulo="Carga por técnico" total={carga.length} error={opError && `operación: ${opError}`} vacio="Ningún técnico con tickets activos o resueltos hoy">
            {carga.map(c => (
              <Barra key={c.id_tecnico} T={T} etiqueta={`${c.nombre} · ${c.resueltos_hoy} resueltos hoy`} valor={c.activos} max={cargaMax}
                color={c.porcentaje_carga >= 80 ? ERROR : AZUL} extra={` · ${c.porcentaje_carga}%`} />
            ))}
          </Panel>

          <Panel T={T} titulo="Solicitudes de insumos" total={solOrd.length} error={errores.solicitudes && `solicitudes: ${errores.solicitudes}`} vacio="Sin solicitudes pendientes">
            {op?.insumos && (
              <Dato T={T} etiqueta="Insumos activos sin stock" valor={`${op.insumos.sin_stock} de ${op.insumos.activos}`} />
            )}
            {solOrd.length > 0
              ? solOrd.map(s => (
                  <FilaSolicitud key={s.id_solicitud} T={T} s={s} ahora={ahora} resaltado={Boolean(resaltados[`s${s.id_solicitud}`])} />
                ))
              : <p style={{ margin: "18px 0", textAlign: "center", fontSize: FS.cuerpo, color: T.textMuted }}>Sin solicitudes pendientes</p>}
          </Panel>

          <Panel T={T} titulo="Abiertas por prioridad" total={Object.values(prios).reduce((a, v) => a + v, 0)} error={errores.tickets && `tickets: ${errores.tickets}`} vacio="Sin tickets abiertos">
            {["Urgente", "Alta", "Media", "Baja"].map(k => (
              <Barra key={k} T={T} etiqueta={k} valor={prios[k] ?? 0} max={pMax} color={prioridadDe(k).color} />
            ))}
          </Panel>

          <Panel T={T} titulo="Por sucursal" total={porSucursal.length} error={opError && `operación: ${opError}`} vacio="Sin incidencias abiertas por sucursal">
            {porSucursal.map(c => <Barra key={c.nombre} T={T} etiqueta={c.nombre} valor={c.total} max={sucMax} color={T.orange} />)}
          </Panel>

          <Panel T={T} titulo="Por departamento" total={porDepto.length} error={opError && `operación: ${opError}`} vacio="Sin incidencias abiertas por departamento">
            {porDepto.map(c => <Barra key={c.nombre} T={T} etiqueta={c.nombre} valor={c.total} max={deptoMax} color={AZUL} />)}
          </Panel>

          <Panel T={T} titulo="Conectados ahora" total={sistema?.conectados?.length ?? 0} vacio="Nadie con sesión abierta en las últimas 12 h">
            {(sistema?.conectados ?? []).map((c, i) => (
              <div key={`${c.nombre}-${i}`} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, padding: "8px 10px", borderRadius: 10, background: T.surfaceAlt }}>
                <div style={{ minWidth: 0 }}>
                  <p style={{ margin: 0, fontSize: FS.cuerpo, fontWeight: 700, color: T.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.nombre}</p>
                  <p style={{ margin: "2px 0 0", fontSize: FS.secundario, color: T.textMuted }}>{c.rol}</p>
                </div>
                <span style={{ fontSize: FS.secundario, color: T.textFaint, whiteSpace: "nowrap" }}>{hace(c.desde, ahora)}</span>
              </div>
            ))}
          </Panel>

          <div style={{ gridColumn: "span 2", minWidth: 0 }}>
            <Panel T={T} titulo="Bitácora de eventos" total={eventos.length}
              vacio={filtroNivel === "TODOS" ? "Sin eventos registrados desde el último arranque" : `Sin eventos ${filtroNivel} en este momento`}
              style={{ maxHeight: 460 }}>
              {sistema?.alertas_hoy && (
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 2 }}>
                  <Pastilla color={sistema.alertas_hoy.errores > 0 ? ERROR : OK}>Errores hoy: {sistema.alertas_hoy.errores}</Pastilla>
                  <Pastilla color={sistema.alertas_hoy.advertencias > 0 ? AVISO : OK}>Avisos hoy: {sistema.alertas_hoy.advertencias}</Pastilla>
                </div>
              )}
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 4 }} role="group" aria-label="Filtrar por nivel">
                {["TODOS", "ERROR", "WARN", "INFO"].map(n => (
                  <button key={n} type="button" onClick={() => setFiltroNivel(n)} aria-pressed={filtroNivel === n}
                    style={{ padding: "4px 10px", borderRadius: 999, fontSize: FS.secundario, fontWeight: 700, cursor: "pointer",
                      border: `1px solid ${filtroNivel === n ? T.orange : T.border}`, background: filtroNivel === n ? `${T.orange}22` : "transparent", color: filtroNivel === n ? T.orange : T.textMuted }}>
                    {n === "TODOS" ? "Todos" : n}
                  </button>
                ))}
              </div>
              {eventos.map((e, i) => (
                <div key={`${e.fecha}-${i}`} style={{ display: "grid", gridTemplateColumns: "auto auto minmax(0,1fr) auto", gap: 10, alignItems: "center", padding: "7px 10px", borderRadius: 8, background: T.surfaceAlt }}>
                  <Pastilla color={COLOR_NIVEL[e.nivel] ?? NEUTRO}>{e.nivel}</Pastilla>
                  <span style={{ fontSize: FS.etiqueta, fontWeight: 700, color: T.textMuted, letterSpacing: "0.04em" }}>{e.modulo}</span>
                  <span style={{ fontSize: FS.secundario, color: T.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{e.mensaje}</span>
                  <span style={{ fontSize: FS.etiqueta, color: T.textFaint, whiteSpace: "nowrap" }}>{hace(e.fecha, ahora)}</span>
                </div>
              ))}
            </Panel>
          </div>
        </div>

        <p style={{ margin: 0, fontSize: FS.etiqueta, color: T.textFaint, textAlign: "right" }}>
          Actualizado {sistema ? new Date(sistema.generado_en).toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit", second: "2-digit" }) : "—"}
          {intervalo ? ` · se actualiza cada ${intervalo / 1000} s` : " · actualización pausada"}
        </p>
      </main>
    </div>
  );
}

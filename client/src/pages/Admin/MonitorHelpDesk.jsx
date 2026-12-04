/**
 * MonitorHelpDesk.jsx
 *
 * Tablero en vivo del help desk para administración. Usa la misma interfaz que
 * el resto del panel (tokens de tema, tarjetas y tipografía del sistema), en
 * modo claro u oscuro. Solo lectura: no tiene formularios de edición.
 *
 *   1. Estado de la cola: sin asignar, en progreso, por vencer, vencidos, nuevos hoy y cumplimiento SLA.
 *   2. Estado de las conexiones: base de datos, Zoho, correo, tiempo real y almacenamiento.
 *   3. Carga por técnico, fallas de hoy y abiertas por prioridad.
 *   4. Listas en vivo: incidencias abiertas y solicitudes de insumos pendientes.
 *
 * Se actualiza con eventos de socket y, como respaldo, cada 30 s.
 * Endpoints: GET /api/tickets/monitor · GET /api/tickets?estatus=En%20proceso
 *            GET /api/solicitudes/pendientes · GET /api/monitor/sistema
 *
 * Solo administradores (la ruta /monitor exige rol admin en main.jsx).
 *
 * @module client/pages/Admin/MonitorHelpDesk
 * @exports MonitorHelpDesk (default)
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Maximize2, Minimize2, ArrowLeft, Moon, Sun, Activity } from "lucide-react";
import { apiFetch } from "../../services/api-client.js";
import { useSocket } from "../../hooks/use-socket.js";
import { useTheme } from "../../context/theme-context.js";
import { getUsuario } from "../../utils/session.js";
import Card from "../../components/Card.jsx";
import { FS } from "../../utils/tipografia.js";

const RECARGA_MS  = 30 * 1000;
const RESALTE_MS  = 20 * 1000;
const SLA_MIN     = 2880; // 48 h
const AVISO_MIN   = 2790; // 46.5 h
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

const aMs = (fecha) => {
  if (!fecha) return NaN;
  const s = String(fecha);
  return new Date(/^\d{4}-\d{2}-\d{2} /.test(s) ? s.replace(" ", "T") : fecha).getTime();
};

/** Estado SLA de un ticket abierto según su antigüedad. */
function estadoSla(fecha, ahora) {
  const t = aMs(fecha);
  if (Number.isNaN(t)) return "normal";
  const min = (ahora - t) / 60000;
  if (min > SLA_MIN) return "vencido";
  if (min >= AVISO_MIN) return "por_vencer";
  return "normal";
}
const COLOR_SLA = { vencido: ERROR, por_vencer: AVISO, normal: OK };

/** "hace 2 h 15 min" */
function hace(fecha, ahora) {
  const t = aMs(fecha);
  if (Number.isNaN(t)) return "";
  const min = Math.max(0, Math.floor((ahora - t) / 60000));
  if (min < 60) return `hace ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `hace ${h} h ${min % 60} min`;
  return `hace ${Math.floor(h / 24)} d ${h % 24} h`;
}

/** Semáforo del cumplimiento: verde ≥ 90 %, ámbar ≥ 75 %, rojo debajo. */
const colorCumplimiento = (p) => (p == null ? NEUTRO : p >= 90 ? OK : p >= 75 ? AVISO : ERROR);

/** Segundos → "3 d 4 h" / "2 h 5 min" / "9 min". */
function duracion(s) {
  if (s == null) return "—";
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  if (d > 0) return `${d} d ${h} h`;
  if (h > 0) return `${h} h ${m} min`;
  return `${m} min`;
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

/** Tarjeta de indicador con franja superior de color. */
function Indicador({ T, titulo, valor, color, sub, alerta }) {
  return (
    <Card T={T} style={{ flex: "1 1 170px", minWidth: 0, borderTop: `3px solid ${color}`, background: alerta ? `${color}12` : T.surface }}>
      <div style={{ padding: "14px 16px" }}>
        <p style={{ margin: 0, fontSize: FS.etiqueta, fontWeight: 700, color: T.textMuted, textTransform: "uppercase", letterSpacing: "0.05em" }}>{titulo}</p>
        <p style={{ margin: "6px 0 0", fontSize: FS.kpi, fontWeight: 800, lineHeight: 1.05, color, fontVariantNumeric: "tabular-nums" }}>{valor}</p>
        {sub && <p style={{ margin: "5px 0 0", fontSize: FS.secundario, color: T.textMuted }}>{sub}</p>}
      </div>
    </Card>
  );
}

/** Contenedor con cabecera, contador y contenido o mensaje vacío. */
function Panel({ T, titulo, total, vacio, children, style }) {
  return (
    <Card T={T} style={{ display: "flex", flexDirection: "column", minWidth: 0, minHeight: 0, ...style }}>
      <Card.Header T={T} title={titulo} actions={total != null && (
        <span style={{ background: T.orange, color: "#fff", fontWeight: 800, fontSize: FS.enfasis, padding: "1px 10px", borderRadius: 999 }}>{total}</span>
      )} />
      <div style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: 12, display: "flex", flexDirection: "column", gap: 8 }}>
        {children ?? <p style={{ margin: "18px 0", textAlign: "center", fontSize: FS.cuerpo, color: T.textMuted }}>{vacio}</p>}
      </div>
    </Card>
  );
}

/** Barra horizontal con etiqueta y valor. */
function Barra({ T, etiqueta, valor, max, color, extra }) {
  const pct = max > 0 ? Math.max(4, Math.round((valor / max) * 100)) : 0;
  return (
    <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) auto", gap: "4px 10px", alignItems: "center" }}>
      <span style={{ fontSize: FS.cuerpo, fontWeight: 600, color: T.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{etiqueta}</span>
      <span style={{ fontSize: FS.cuerpo, fontWeight: 800, color, fontVariantNumeric: "tabular-nums" }}>{valor}{extra}</span>
      <div style={{ gridColumn: "1 / -1", height: 6, borderRadius: 999, background: T.surfaceAlt, overflow: "hidden" }}>
        <div style={{ width: `${valor > 0 ? pct : 0}%`, height: "100%", background: color, borderRadius: 999, transition: "width .6s" }} />
      </div>
    </div>
  );
}

/** Fila de un servicio con su estado y tiempo de respuesta. */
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
        {s.estado !== "desactivado" && <span style={{ fontSize: FS.secundario, color: T.textFaint, fontVariantNumeric: "tabular-nums" }}>{s.ms} ms</span>}
      </div>
    </div>
  );
}

function FilaTicket({ T, t, ahora, resaltado }) {
  const sla = estadoSla(t.fecha_subido, ahora);
  const p = prioridadDe(t.prioridad);
  return (
    <div style={{
      display: "grid", gridTemplateColumns: "auto minmax(0,1fr) auto", gap: 12, alignItems: "center",
      padding: "10px 12px", borderRadius: 10,
      background: resaltado ? `${T.orange}1f` : T.surfaceAlt,
      border: `1px solid ${resaltado ? T.orange : T.border}`,
      borderLeft: `5px solid ${COLOR_SLA[sla]}`,
    }}>
      <div style={{ display: "flex", flexDirection: "column", gap: 5, alignItems: "flex-start", minWidth: 110 }}>
        <span style={{ fontFamily: "'JetBrains Mono','Courier New',monospace", fontWeight: 700, fontSize: FS.enfasis, color: T.text }}>{t.folio_ticket}</span>
        <Pastilla color={p.color}>{t.prioridad}</Pastilla>
      </div>
      <div style={{ minWidth: 0 }}>
        <p style={{ margin: 0, fontWeight: 700, fontSize: FS.cuerpo, color: T.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{t.titulo || "Sin título"}</p>
        <p style={{ margin: "2px 0 0", fontSize: FS.secundario, color: T.textMuted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {[t.nombre_empleado, t.nombre_categoria, t.resuelto_por_np ? `Técnico: ${t.resuelto_por_np}` : "Sin asignar"].filter(Boolean).join(" · ")}
        </p>
      </div>
      <div style={{ textAlign: "right", display: "flex", flexDirection: "column", gap: 4, alignItems: "flex-end" }}>
        <span style={{ fontSize: FS.secundario, color: T.textFaint, whiteSpace: "nowrap" }}>{hace(t.fecha_subido, ahora)}</span>
        {sla !== "normal" && <Pastilla color={COLOR_SLA[sla]}>{sla === "vencido" ? "SLA vencido" : "Por vencer"}</Pastilla>}
      </div>
    </div>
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

export default function MonitorHelpDesk() {
  const navigate = useNavigate();
  const usuario  = getUsuario();
  const { T, dark, toggleDark } = useTheme();
  const [mon, setMon]               = useState(null);
  const [sistema, setSistema]       = useState(null);
  const [incidencias, setInc]       = useState([]);
  const [solicitudes, setSol]       = useState([]);
  const [error, setError]           = useState(false);
  const [ahora, setAhora]           = useState(() => Date.now());
  const [resaltados, setResaltados] = useState({});
  const [pantallaCompleta, setPC]   = useState(false);
  const cargando = useRef(false);

  const cargar = useCallback(async () => {
    if (cargando.current) return;
    cargando.current = true;
    try {
      const [rMon, rInc, rSol, rSis] = await Promise.all([
        apiFetch("/api/tickets/monitor"),
        apiFetch("/api/tickets?estatus=En%20proceso&limit=200"),
        apiFetch("/api/solicitudes/pendientes?limit=200"),
        apiFetch("/api/monitor/sistema"),
      ]);
      if (!rMon.ok || !rInc.ok || !rSol.ok) throw new Error("respuesta");
      const m   = await rMon.json();
      const inc = await rInc.json();
      const sol = await rSol.json();
      setMon(m);
      setInc(Array.isArray(inc?.data) ? inc.data : []);
      setSol(Array.isArray(sol?.data) ? sol.data : []);
      // El estado de conexiones es independiente: si falla, no tumba el resto del tablero.
      setSistema(rSis.ok ? await rSis.json() : null);
      setError(false);
    } catch {
      setError(true);
    } finally {
      cargando.current = false;
    }
  }, []);

  useEffect(() => { cargar(); }, [cargar]);
  useEffect(() => { const id = setInterval(cargar, RECARGA_MS); return () => clearInterval(id); }, [cargar]);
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

  // Incidencias: vencidas primero, luego por vencer, y dentro de cada grupo por prioridad y antigüedad.
  const incOrd = useMemo(() => {
    const peso = { vencido: 0, por_vencer: 1, normal: 2 };
    return [...incidencias].sort((a, b) =>
      peso[estadoSla(a.fecha_subido, ahora)] - peso[estadoSla(b.fecha_subido, ahora)]
      || prioridadDe(a.prioridad).rank - prioridadDe(b.prioridad).rank
      || String(a.fecha_subido).localeCompare(String(b.fecha_subido)));
  }, [incidencias, ahora]);

  const solOrd = useMemo(() => [...solicitudes].sort((a, b) =>
    prioridadDe(a.prioridad).rank - prioridadDe(b.prioridad).rank
    || String(a.fecha).localeCompare(String(b.fecha))), [solicitudes]);

  const r = mon?.resumen;
  const sla = mon?.sla;
  const carga = mon?.carga ?? [];
  const cargaMax = Math.max(1, ...carga.map(c => c.activos));
  const cats = mon?.categorias_hoy ?? [];
  const catsMax = Math.max(1, ...cats.map(c => c.total));
  const prios = mon?.prioridades ?? {};
  const pMax = Math.max(1, ...Object.values(prios));
  const urgentesTotal = (prios.Urgente ?? 0) + solOrd.filter(s => s.prioridad === "Urgente").length;
  const serviciosFalla = (sistema?.servicios ?? []).filter(s => s.estado === "error").length;

  const hora = new Date(ahora).toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit" });
  const fechaTxt = new Date(ahora).toLocaleDateString("es-MX", { weekday: "long", day: "numeric", month: "long" });

  const botonIcono = { width: 34, height: 34, display: "flex", alignItems: "center", justifyContent: "center", borderRadius: 10, border: `1px solid ${T.border}`, background: T.surfaceAlt, color: T.textMuted, cursor: "pointer" };

  return (
    <div style={{ minHeight: "100vh", background: T.bg, color: T.text, fontFamily: "'Inter','Segoe UI',sans-serif", display: "flex", flexDirection: "column" }}>

      {/* Cabecera */}
      <header style={{ background: T.surface, borderBottom: `1px solid ${T.border}`, padding: "12px 20px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 14, flexWrap: "wrap", boxShadow: "0 1px 4px rgba(0,0,0,0.05)" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
          <div style={{ width: 3, height: 34, borderRadius: 999, background: `linear-gradient(180deg,${T.orange},#ffb347)` }} />
          <div style={{ minWidth: 0 }}>
            <h1 style={{ margin: 0, fontSize: FS.titulo, fontWeight: 800, letterSpacing: "-0.01em" }}>Monitor HelpDesk</h1>
            <p style={{ margin: "1px 0 0", fontSize: FS.secundario, color: T.textMuted, textTransform: "capitalize" }}>Panel de Administración · {fechaTxt}</p>
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          {error && <Pastilla color={AVISO}>Sin conexión: reintentando</Pastilla>}
          {serviciosFalla > 0 && <Pastilla color={ERROR}>{serviciosFalla} servicio{serviciosFalla !== 1 ? "s" : ""} con falla</Pastilla>}
          {urgentesTotal > 0 && <Pastilla color={ERROR}>{urgentesTotal} urgente{urgentesTotal !== 1 ? "s" : ""}</Pastilla>}
          <span style={{ fontSize: FS.subtitulo, fontWeight: 800, fontVariantNumeric: "tabular-nums", padding: "0 6px" }}>{hora}</span>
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

      <main style={{ flex: 1, padding: "16px 20px 24px", display: "flex", flexDirection: "column", gap: 14, minWidth: 0 }}>

        {/* 1: cola y SLA */}
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
          <Indicador T={T} titulo="Sin asignar" valor={r?.sin_asignar ?? "—"} color={r?.sin_asignar > 0 ? T.orange : T.text} alerta={r?.sin_asignar > 0} sub="Esperando técnico" />
          <Indicador T={T} titulo="En progreso" valor={r?.en_progreso ?? "—"} color={AZUL} sub="Con técnico asignado" />
          <Indicador T={T} titulo="Por vencer SLA" valor={r?.por_vencer ?? "—"} color={r?.por_vencer > 0 ? AVISO : T.text} alerta={r?.por_vencer > 0} sub="Entre 46.5 h y 48 h" />
          <Indicador T={T} titulo="SLA vencido" valor={r?.vencidos ?? "—"} color={r?.vencidos > 0 ? ERROR : T.text} alerta={r?.vencidos > 0} sub="Más de 48 h abiertos" />
          <Indicador T={T} titulo="Nuevos hoy" valor={r?.nuevos_hoy ?? "—"} color={MORADO} sub={`${r?.cerrados_hoy ?? 0} cerrados hoy`} />
          <Indicador T={T} titulo="Cumplimiento 7 días"
            valor={sla?.porcentaje != null ? `${sla.porcentaje}%` : "—"}
            color={colorCumplimiento(sla?.porcentaje)}
            sub={`${sla?.dentro ?? 0} de ${sla?.cerrados ?? 0} dentro de SLA · MTTR ${mon?.mttr_horas != null ? `${mon.mttr_horas} h` : "—"}`} />
        </div>

        {/* 2: conexiones del sistema */}
        <div style={{ display: "grid", gridTemplateColumns: "minmax(0,2fr) minmax(0,1fr)", gap: 14 }}>
          <Panel T={T} titulo="Conexiones del sistema" total={sistema ? `${sistema.servicios.filter(s => s.estado === "ok").length}/${sistema.servicios.length}` : null} vacio="No se pudo consultar el estado de las conexiones">
            {sistema && sistema.servicios.map(s => <FilaServicio key={s.clave} T={T} s={s} />)}
          </Panel>
          <Panel T={T} titulo="Servidor" vacio="Sin datos">
            {sistema && (
              <div style={{ display: "flex", flexDirection: "column", gap: 10, padding: 4 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, color: T.textMuted, fontSize: FS.secundario }}><Activity size={14} /> Tiempo activo</div>
                <p style={{ margin: 0, fontSize: FS.subtitulo, fontWeight: 800, fontVariantNumeric: "tabular-nums" }}>{duracion(sistema.servidor.uptime_s)}</p>
                <p style={{ margin: 0, fontSize: FS.secundario, color: T.textMuted }}>Memoria en uso: <strong style={{ color: T.text }}>{sistema.servidor.memoria_mb} MB</strong></p>
                <p style={{ margin: 0, fontSize: FS.secundario, color: T.textMuted }}>Node {sistema.servidor.node} · {sistema.servidor.entorno}</p>
                <p style={{ margin: "6px 0 0", fontSize: FS.etiqueta, color: T.textFaint }}>Actualizado {new Date(sistema.generado_en).toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}</p>
              </div>
            )}
          </Panel>
        </div>

        {/* 3 y 4: listas en vivo y carga */}
        <div style={{ flex: 1, minHeight: 0, display: "grid", gridTemplateColumns: "minmax(0,2fr) minmax(0,1fr) minmax(0,1.4fr)", gap: 14, alignItems: "start" }}>
          <Panel T={T} titulo="Incidencias abiertas" total={incOrd.length} vacio="Sin incidencias abiertas" style={{ maxHeight: 620 }}>
            {incOrd.map(t => (
              <FilaTicket key={t.id_ticket} T={T} t={t} ahora={ahora} resaltado={Boolean(resaltados[`t${t.id_ticket}`])} />
            ))}
          </Panel>

          <div style={{ display: "flex", flexDirection: "column", gap: 14, minWidth: 0 }}>
            <Panel T={T} titulo="Carga por técnico" total={carga.length} vacio="Ningún técnico con tickets activos">
              {carga.map(c => (
                <Barra key={c.id_tecnico} T={T} etiqueta={c.nombre} valor={c.activos} max={cargaMax}
                  color={c.vencidos > 0 ? ERROR : AZUL}
                  extra={c.vencidos > 0 ? ` · ${c.vencidos} vencido${c.vencidos !== 1 ? "s" : ""}` : ""} />
              ))}
            </Panel>
            <Panel T={T} titulo="Fallas de hoy" total={cats.reduce((a, c) => a + c.total, 0)} vacio="Sin incidencias hoy">
              {cats.map(c => <Barra key={c.nombre} T={T} etiqueta={c.nombre} valor={c.total} max={catsMax} color={T.orange} />)}
            </Panel>
            <Panel T={T} titulo="Abiertas por prioridad" total={Object.values(prios).reduce((a, v) => a + v, 0)} vacio="Sin tickets abiertos">
              {["Urgente", "Alta", "Media", "Baja"].map(k => (
                <Barra key={k} T={T} etiqueta={k} valor={prios[k] ?? 0} max={pMax} color={prioridadDe(k).color} />
              ))}
            </Panel>
          </div>

          <Panel T={T} titulo="Solicitudes de insumos" total={solOrd.length} vacio="Sin solicitudes pendientes" style={{ maxHeight: 620 }}>
            {solOrd.map(s => (
              <FilaSolicitud key={s.id_solicitud} T={T} s={s} ahora={ahora} resaltado={Boolean(resaltados[`s${s.id_solicitud}`])} />
            ))}
          </Panel>
        </div>
      </main>
    </div>
  );
}

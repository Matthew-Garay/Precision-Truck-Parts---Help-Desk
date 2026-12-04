/**
 * MonitorHelpDesk.jsx
 *
 * Tablero en vivo para una pantalla de pared o TV: todo lo que está abierto en
 * el help desk, sin navegar.
 *   - Izquierda: incidencias (tickets) en proceso.
 *   - Derecha: solicitudes de insumos pendientes.
 * Se actualiza con los eventos de socket (nuevo, actualizado, en atención…) y,
 * como respaldo, recarga cada 60 s. Lo nuevo se resalta 20 s.
 *
 * Solo administradores (la ruta /monitor exige rol admin en main.jsx).
 *
 * Endpoints: GET /api/tickets?estatus=En proceso · GET /api/solicitudes/pendientes
 *
 * @module client/pages/Admin/MonitorHelpDesk
 * @requires ../../hooks/use-socket.js
 * @requires ../../services/api-client.js
 * @exports MonitorHelpDesk (default)
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Maximize2, Minimize2 } from "lucide-react";
import { apiFetch } from "../../services/api-client.js";
import { useSocket } from "../../hooks/use-socket.js";
import { getUsuario } from "../../utils/session.js";

const RECARGA_MS   = 60 * 1000;
const RESALTE_MS   = 20 * 1000;
const EVENTOS_INC  = ["ticket:nuevo", "ticket:actualizado", "ticket:en_atencion", "ticket:confirmado", "ticket:cancelado", "ticket:sla_warning"];
const EVENTOS_SOL  = ["solicitud:nueva", "solicitud:actualizada"];

const PRIORIDAD = {
  Urgente: { rank: 0, color: "#dc2626", bg: "rgba(220,38,38,0.18)" },
  Alta:    { rank: 1, color: "#ea580c", bg: "rgba(234,88,12,0.18)" },
  Media:   { rank: 2, color: "#ca8a04", bg: "rgba(202,138,4,0.18)" },
  Baja:    { rank: 3, color: "#16a34a", bg: "rgba(22,163,74,0.18)" },
};
const prioridadDe = (p) => PRIORIDAD[p] ?? PRIORIDAD.Media;

/** "hace 2 h 15 min" a partir de una fecha MySQL o ISO. */
function hace(fecha, ahora) {
  if (!fecha) return "";
  const t = new Date(/^\d{4}-\d{2}-\d{2} /.test(String(fecha)) ? String(fecha).replace(" ", "T") : fecha).getTime();
  if (Number.isNaN(t)) return "";
  const min = Math.max(0, Math.floor((ahora - t) / 60000));
  if (min < 60) return `hace ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `hace ${h} h ${min % 60} min`;
  return `hace ${Math.floor(h / 24)} d ${h % 24} h`;
}

const ordenar = (lista) => [...lista].sort((a, b) =>
  prioridadDe(a.prioridad).rank - prioridadDe(b.prioridad).rank
  || String(a.fecha_subido ?? a.fecha ?? "").localeCompare(String(b.fecha_subido ?? b.fecha ?? "")));

function Fila({ item, folio, titulo, sub, fecha, resaltado, ahora }) {
  const p = prioridadDe(item.prioridad);
  return (
    <div style={{
      display: "grid", gridTemplateColumns: "auto 1fr auto", gap: "14px", alignItems: "center",
      padding: "14px 18px", borderRadius: "12px",
      background: resaltado ? "rgba(244,121,32,0.22)" : "rgba(255,255,255,0.04)",
      border: `1px solid ${resaltado ? "#F47920" : "rgba(255,255,255,0.08)"}`,
      borderLeft: `6px solid ${p.color}`,
      transition: "background .4s, border-color .4s",
    }}>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: "6px", minWidth: "128px" }}>
        <span style={{ fontFamily: "monospace", fontWeight: 700, fontSize: "18px", color: "#F8FAFC" }}>{folio}</span>
        <span style={{ background: p.bg, color: p.color, fontWeight: 800, fontSize: "14px", padding: "3px 10px", borderRadius: "999px", textTransform: "uppercase", letterSpacing: "0.04em" }}>
          {item.prioridad || "Media"}
        </span>
      </div>
      <div style={{ minWidth: 0 }}>
        <p style={{ margin: 0, fontWeight: 700, fontSize: "20px", color: "#F8FAFC", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{titulo}</p>
        <p style={{ margin: "4px 0 0", fontSize: "16px", color: "#CBD5E1", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{sub}</p>
      </div>
      <span style={{ fontSize: "15px", color: "#94A3B8", whiteSpace: "nowrap", textAlign: "right" }}>{hace(fecha, ahora)}</span>
    </div>
  );
}

function Columna({ titulo, total, vacio, children }) {
  return (
    <section style={{ display: "flex", flexDirection: "column", minHeight: 0, background: "rgba(255,255,255,0.02)", borderRadius: "16px", border: "1px solid rgba(255,255,255,0.08)", overflow: "hidden" }}>
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "14px 18px", borderBottom: "1px solid rgba(255,255,255,0.08)" }}>
        <h2 style={{ margin: 0, fontSize: "20px", fontWeight: 800, color: "#F8FAFC", textTransform: "uppercase", letterSpacing: "0.04em" }}>{titulo}</h2>
        <span style={{ background: "#F47920", color: "#fff", fontWeight: 800, fontSize: "20px", padding: "2px 14px", borderRadius: "999px" }}>{total}</span>
      </header>
      <div style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: "12px", display: "flex", flexDirection: "column", gap: "10px" }}>
        {total === 0 ? <p style={{ margin: "24px", textAlign: "center", fontSize: "20px", color: "#94A3B8" }}>{vacio}</p> : children}
      </div>
    </section>
  );
}

export default function MonitorHelpDesk() {
  const usuario = getUsuario();
  const [incidencias, setIncidencias] = useState([]);
  const [solicitudes, setSolicitudes] = useState([]);
  const [error, setError]             = useState(false);
  const [ahora, setAhora]             = useState(() => Date.now());
  const [resaltados, setResaltados]   = useState({});
  const [pantallaCompleta, setPC]     = useState(false);
  const cargando = useRef(false);

  const cargar = useCallback(async () => {
    if (cargando.current) return;
    cargando.current = true;
    try {
      const [rInc, rSol] = await Promise.all([
        apiFetch("/api/tickets?estatus=En%20proceso&limit=200"),
        apiFetch("/api/solicitudes/pendientes?limit=200"),
      ]);
      if (!rInc.ok || !rSol.ok) throw new Error("respuesta");
      const inc = await rInc.json();
      const sol = await rSol.json();
      setIncidencias(Array.isArray(inc?.data) ? inc.data : []);
      setSolicitudes(Array.isArray(sol?.data) ? sol.data : []);
      setError(false);
    } catch {
      setError(true);
    } finally {
      cargando.current = false;
    }
  }, []);

  useEffect(() => { cargar(); }, [cargar]);

  // Respaldo por si se pierde el socket.
  useEffect(() => {
    const id = setInterval(cargar, RECARGA_MS);
    return () => clearInterval(id);
  }, [cargar]);

  // Reloj y cuenta de los minutos transcurridos.
  useEffect(() => {
    const id = setInterval(() => setAhora(Date.now()), 15000);
    return () => clearInterval(id);
  }, []);

  // Marca como nuevo lo que llega por socket durante RESALTE_MS.
  const marcar = useCallback((clave) => {
    setResaltados(prev => ({ ...prev, [clave]: true }));
    setTimeout(() => setResaltados(prev => { const n = { ...prev }; delete n[clave]; return n; }), RESALTE_MS);
  }, []);

  useSocket(usuario?.id_empleado, ({ tipo, data }) => {
    if (EVENTOS_INC.includes(tipo) || EVENTOS_SOL.includes(tipo)) {
      if (tipo === "ticket:nuevo" && data?.id_ticket)    marcar(`t${data.id_ticket}`);
      if (tipo === "solicitud:nueva" && data?.id_solicitud) marcar(`s${data.id_solicitud}`);
      cargar();
    }
  });

  // Pantalla completa (para la TV).
  useEffect(() => {
    const cambio = () => setPC(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", cambio);
    return () => document.removeEventListener("fullscreenchange", cambio);
  }, []);
  const alternarPantalla = () => {
    if (document.fullscreenElement) document.exitFullscreen?.();
    else document.documentElement.requestFullscreen?.();
  };

  const incOrd = useMemo(() => ordenar(incidencias), [incidencias]);
  const solOrd = useMemo(() => ordenar(solicitudes), [solicitudes]);
  const urgentes = incOrd.filter(i => i.prioridad === "Urgente").length + solOrd.filter(s => s.prioridad === "Urgente").length;
  const hora = new Date(ahora).toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit" });
  const fechaTxt = new Date(ahora).toLocaleDateString("es-MX", { weekday: "long", day: "numeric", month: "long" });

  return (
    <div style={{ minHeight: "100vh", height: "100vh", display: "flex", flexDirection: "column", gap: "16px", padding: "20px 24px", boxSizing: "border-box", background: "#0B1120", color: "#F8FAFC", fontFamily: "'Inter','Segoe UI',sans-serif" }}>
      <header style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "16px", flexWrap: "wrap" }}>
        <div>
          <h1 style={{ margin: 0, fontSize: "30px", fontWeight: 800 }}>Monitor HelpDesk</h1>
          <p style={{ margin: "2px 0 0", fontSize: "16px", color: "#94A3B8", textTransform: "capitalize" }}>{fechaTxt}</p>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: "14px", flexWrap: "wrap" }}>
          <span style={{ fontSize: "16px", color: "#CBD5E1" }}>Incidencias <b style={{ color: "#F8FAFC", fontSize: "22px" }}>{incOrd.length}</b></span>
          <span style={{ fontSize: "16px", color: "#CBD5E1" }}>Insumos <b style={{ color: "#F8FAFC", fontSize: "22px" }}>{solOrd.length}</b></span>
          {urgentes > 0 && <span style={{ background: "rgba(220,38,38,0.2)", color: "#fca5a5", fontWeight: 800, fontSize: "16px", padding: "6px 14px", borderRadius: "999px" }}>{urgentes} urgente{urgentes !== 1 ? "s" : ""}</span>}
          {error && <span style={{ background: "rgba(234,179,8,0.2)", color: "#fde047", fontSize: "15px", padding: "6px 14px", borderRadius: "999px" }}>Sin conexión: reintentando</span>}
          <span style={{ fontSize: "36px", fontWeight: 800, fontVariantNumeric: "tabular-nums" }}>{hora}</span>
          <button type="button" onClick={alternarPantalla} aria-label={pantallaCompleta ? "Salir de pantalla completa" : "Pantalla completa"}
            style={{ background: "rgba(255,255,255,0.08)", border: "1px solid rgba(255,255,255,0.15)", color: "#F8FAFC", borderRadius: "10px", padding: "10px", cursor: "pointer", display: "flex" }}>
            {pantallaCompleta ? <Minimize2 size={22} /> : <Maximize2 size={22} />}
          </button>
        </div>
      </header>

      <div style={{ flex: 1, minHeight: 0, display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(420px, 1fr))", gap: "16px" }}>
        <Columna titulo="Incidencias en proceso" total={incOrd.length} vacio="Sin incidencias abiertas">
          {incOrd.map(t => (
            <Fila key={t.id_ticket} item={t} folio={t.folio_ticket}
              titulo={t.titulo || "Sin título"}
              sub={[t.nombre_empleado, t.nombre_departamento, t.nombre_categoria].filter(Boolean).join(" · ")}
              fecha={t.fecha_subido} ahora={ahora}
              resaltado={Boolean(resaltados[`t${t.id_ticket}`])} />
          ))}
        </Columna>
        <Columna titulo="Solicitudes de insumos" total={solOrd.length} vacio="Sin solicitudes pendientes">
          {solOrd.map(s => (
            <Fila key={s.id_solicitud} item={s} folio={s.folio_solicitud}
              titulo={s.nombre_empleado || "Solicitud"}
              sub={[s.total_insumos ? `${s.total_insumos} insumo${s.total_insumos !== 1 ? "s" : ""}` : "", s.insumos_nombres, s.nombre_sucursal].filter(Boolean).join(" · ")}
              fecha={s.fecha} ahora={ahora}
              resaltado={Boolean(resaltados[`s${s.id_solicitud}`])} />
          ))}
        </Columna>
      </div>
    </div>
  );
}

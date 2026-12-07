/**
 * MonitorBarra.jsx — Barra superior del Monitor del servidor.
 *
 * Negra como la del sistema, con el logo blanco: nombre del equipo, dirección,
 * sistema, CPU y RAM; estado general (la peor alerta manda); reloj, intervalo
 * de actualización, actualizar, tema, pantalla completa y Panel.
 * Es una barra alta y legible; en pantallas angostas sus dos grupos se apilan.
 *
 * @module client/components/Monitor/MonitorBarra
 */
import { Maximize2, Minimize2, Moon, RefreshCw, Sun } from "lucide-react";
import { INTERVALOS, OK, AVISO, ERROR } from "./monitor-utils.js";
import { FS } from "../../utils/tipografia.js";

const COLOR_ESTADO = { Operativo: OK, "Con avisos": AVISO, "Crítico": ERROR };

const BOTON = {
  height: 40, minWidth: 40, padding: "0 12px", display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6,
  borderRadius: 8, border: "1px solid rgba(255,255,255,0.28)", background: "transparent", color: "#fff",
  fontSize: FS.cuerpo, fontWeight: 700, cursor: "pointer", flexShrink: 0,
};

export default function MonitorBarra({
  T, dark, toggleDark, sistema, hora, intervalo, onIntervalo, cargando, onRefrescar,
  onPanel, pantallaCompleta, onPantalla, parcial,
}) {
  const host = sistema?.host;
  const eg = sistema?.estado_general;
  const color = COLOR_ESTADO[eg?.nivel] ?? "#94a3b8";
  const detalle = host
    ? [host.hostname, host.url_red?.replace(/^https?:\/\//, ""), host.sistema, host.cpu_modelo, sistema?.recursos?.ram ? `${sistema.recursos.ram.total_gb} GB` : null].filter(Boolean).join(" · ")
    : "Conectando con el servidor…";

  return (
    <header className="mon-barra" style={{ background: T.sidebar ?? "#000", color: "#fff", padding: "16px clamp(14px, 2.5vw, 32px)", minHeight: 84 }}>
      <div className="mon-barra-izq">
        <img src="/assets/img/logo blanco.png" alt="Precision HelpDesk" className="mon-barra-logo" />
        <span aria-hidden="true" className="mon-ocultar-movil" style={{ width: 1, height: 40, background: "rgba(255,255,255,0.2)" }} />
        <div style={{ minWidth: 0, flex: "1 1 260px" }}>
          <h1 style={{ margin: 0, fontSize: FS.titulo, fontWeight: 800, lineHeight: 1.2 }}>Monitor del servidor</h1>
          <p className="mon-texto" style={{ margin: "2px 0 0", fontSize: FS.cuerpo, color: "rgba(255,255,255,0.65)" }} title={detalle}>{detalle}</p>
        </div>
        {eg && (
          <span style={{ display: "inline-flex", alignItems: "center", gap: 8, padding: "6px 14px", borderRadius: 999, fontSize: FS.cuerpo, fontWeight: 700, background: `${color}33`, color: "#fff", whiteSpace: "nowrap" }}>
            <i aria-hidden="true" style={{ width: 9, height: 9, borderRadius: "50%", background: color }} />
            {eg.nivel}{eg.avisos ? ` · ${eg.avisos} ${eg.avisos === 1 ? "aviso" : "avisos"}` : ""}
          </span>
        )}
        {parcial && <span style={{ fontSize: FS.cuerpo, color: "#fcd34d", whiteSpace: "nowrap" }}>Datos parciales</span>}
      </div>

      <div className="mon-barra-der">
        <span className="mon-barra-hora" style={{ fontSize: FS.kpi, fontWeight: 800, fontVariantNumeric: "tabular-nums" }}>{hora}</span>
        <select aria-label="Actualización automática" value={intervalo} onChange={(e) => onIntervalo(Number(e.target.value))}
          style={{ ...BOTON, background: "#000", paddingRight: 8 }}>
          {INTERVALOS.map(i => <option key={i.valor} value={i.valor}>{i.valor ? `Cada ${i.etiqueta}` : "Manual"}</option>)}
        </select>
        <button type="button" onClick={onRefrescar} aria-label="Actualizar ahora" title="Actualizar ahora" style={BOTON}>
          <RefreshCw size={17} className={cargando ? "mon-giro" : undefined} />
        </button>
        <button type="button" onClick={() => toggleDark(!dark)} aria-label={dark ? "Cambiar a modo claro" : "Cambiar a modo oscuro"} style={BOTON}>
          {dark ? <Sun size={17} /> : <Moon size={17} />}
        </button>
        <button type="button" onClick={onPantalla} aria-label={pantallaCompleta ? "Salir de pantalla completa" : "Pantalla completa"} style={BOTON}>
          {pantallaCompleta ? <Minimize2 size={17} /> : <Maximize2 size={17} />}
        </button>
        <button type="button" onClick={onPanel} style={{ ...BOTON, background: T.orange, borderColor: T.orange }}>Panel</button>
      </div>
    </header>
  );
}

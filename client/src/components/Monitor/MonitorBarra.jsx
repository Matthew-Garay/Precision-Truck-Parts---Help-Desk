/**
 * MonitorBarra.jsx — Barra superior del Monitor del servidor.
 *
 * Negra como la del sistema, con el logo blanco: nombre del equipo, dirección,
 * sistema, CPU y RAM; estado general (la peor alerta manda); reloj, intervalo
 * de actualización, actualizar, exportar, tema, pantalla completa y Panel.
 *
 * @module client/components/Monitor/MonitorBarra
 */
import { Download, Maximize2, Minimize2, Moon, RefreshCw, Sun } from "lucide-react";
import { INTERVALOS, OK, AVISO, ERROR } from "./monitor-utils.js";
import { FS } from "../../utils/tipografia.js";

const COLOR_ESTADO = { Operativo: OK, "Con avisos": AVISO, "Crítico": ERROR };

export default function MonitorBarra({
  T, dark, toggleDark, sistema, hora, intervalo, onIntervalo, cargando, onRefrescar,
  onJson, onCsv, onPanel, pantallaCompleta, onPantalla, parcial,
}) {
  const host = sistema?.host;
  const eg = sistema?.estado_general;
  const color = COLOR_ESTADO[eg?.nivel] ?? "#94a3b8";
  const boton = { height: 30, minWidth: 30, padding: "0 9px", display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6,
    borderRadius: 6, border: "1px solid rgba(255,255,255,0.28)", background: "transparent", color: "#fff", fontSize: FS.secundario, fontWeight: 700, cursor: "pointer" };
  const detalle = host
    ? [host.hostname, host.url_red?.replace(/^https?:\/\//, ""), host.sistema, host.cpu_modelo, sistema?.recursos?.ram ? `${sistema.recursos.ram.total_gb} GB` : null].filter(Boolean).join(" · ")
    : "Conectando con el servidor…";

  return (
    <header className="mon-barra" style={{ position: "sticky", top: 0, zIndex: 30, background: T.sidebar ?? "#000", color: "#fff", padding: "8px clamp(12px, 2vw, 24px)" }}>
      <div className="mon-barra-izq">
        <img src="/assets/img/logo blanco.png" alt="Precision HelpDesk" style={{ height: 32, width: "auto" }} />
        <span aria-hidden="true" style={{ width: 1, height: 28, background: "rgba(255,255,255,0.2)" }} />
        <div style={{ minWidth: 0 }}>
          <h1 style={{ margin: 0, fontSize: FS.subtitulo, fontWeight: 800, lineHeight: 1.2 }}>Monitor del servidor</h1>
          <p className="mon-texto" style={{ margin: 0, fontSize: FS.secundario, color: "rgba(255,255,255,0.6)", maxWidth: "60vw" }} title={detalle}>{detalle}</p>
        </div>
        {eg && (
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "3px 10px", borderRadius: 999, fontSize: FS.secundario, fontWeight: 700, background: `${color}33`, color: "#fff" }}>
            <i aria-hidden="true" style={{ width: 7, height: 7, borderRadius: "50%", background: color }} />
            {eg.nivel}{eg.avisos ? ` · ${eg.avisos} ${eg.avisos === 1 ? "aviso" : "avisos"}` : ""}
          </span>
        )}
        {parcial && <span style={{ fontSize: FS.secundario, color: "#fcd34d" }}>Datos parciales</span>}
      </div>

      <div className="mon-barra-der">
        <span style={{ fontSize: FS.subtitulo, fontWeight: 800, fontVariantNumeric: "tabular-nums" }}>{hora}</span>
        <select aria-label="Actualización automática" value={intervalo} onChange={(e) => onIntervalo(Number(e.target.value))}
          style={{ ...boton, background: "#000", paddingRight: 6 }}>
          {INTERVALOS.map(i => <option key={i.valor} value={i.valor}>{i.valor ? `Cada ${i.etiqueta}` : "Manual"}</option>)}
        </select>
        <button type="button" onClick={onRefrescar} aria-label="Actualizar ahora" title="Actualizar ahora" style={boton}>
          <RefreshCw size={15} className={cargando ? "mon-giro" : undefined} />
        </button>
        <button type="button" onClick={onJson} disabled={!sistema} aria-label="Exportar diagnóstico en JSON" style={{ ...boton, opacity: sistema ? 1 : 0.5 }}>
          <Download size={15} /> JSON
        </button>
        <button type="button" onClick={onCsv} disabled={!sistema} aria-label="Exportar diagnóstico en CSV" style={{ ...boton, opacity: sistema ? 1 : 0.5 }}>CSV</button>
        <button type="button" onClick={() => toggleDark(!dark)} aria-label={dark ? "Cambiar a modo claro" : "Cambiar a modo oscuro"} style={boton}>
          {dark ? <Sun size={15} /> : <Moon size={15} />}
        </button>
        <button type="button" onClick={onPantalla} aria-label={pantallaCompleta ? "Salir de pantalla completa" : "Pantalla completa"} style={boton}>
          {pantallaCompleta ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
        </button>
        <button type="button" onClick={onPanel} style={{ ...boton, background: T.orange, borderColor: T.orange }}>Panel</button>
      </div>
    </header>
  );
}

/**
 * MonitorCabecera.jsx — Cabecera fija del Monitor HelpDesk.
 *
 * Logotipo del proyecto (versión blanca en modo oscuro, negra en claro),
 * título, badge de entorno y estado global a la izquierda. Reloj, intervalo
 * de refresco, acciones de exportación, navegación y pantalla completa a la derecha.
 *
 * @module client/components/Monitor/MonitorCabecera
 * @exports MonitorCabecera (default)
 */
import { ArrowLeft, Download, Maximize2, Minimize2, Moon, RefreshCw, Sun } from "lucide-react";
import { Pastilla } from "./MonitorPrimitivos.jsx";
import { INTERVALOS, ERROR, AVISO } from "./monitor-utils.js";
import { FS } from "../../utils/tipografia.js";

export default function MonitorCabecera({
  T, dark, toggleDark, sistema, salud, urgentes, parcial, hora, fechaTxt,
  intervalo, onIntervalo, cargando, onRefrescar, onJson, onCsv, onPanel,
  pantallaCompleta, onPantalla,
}) {
  const botonIcono = { width: 34, height: 34, display: "flex", alignItems: "center", justifyContent: "center", borderRadius: 10, border: `1px solid ${T.border}`, background: T.surfaceAlt, color: T.textMuted, cursor: "pointer", flexShrink: 0 };
  const botonTexto = { ...botonIcono, width: "auto", padding: "0 12px", gap: 6, fontSize: FS.secundario, fontWeight: 700, color: T.text };
  const selector = { height: 34, borderRadius: 10, border: `1px solid ${T.border}`, background: T.surfaceAlt, color: T.text, fontSize: FS.secundario, fontWeight: 600, padding: "0 10px", cursor: "pointer" };

  return (
    <header style={{ position: "sticky", top: 0, zIndex: 30, background: T.surface, borderBottom: `1px solid ${T.border}`, padding: "10px clamp(12px, 2vw, 28px)", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 14, flexWrap: "wrap" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 14, minWidth: 0, flexWrap: "wrap" }}>
        <img
          src={dark ? "/assets/img/logo blanco.png" : "/assets/img/logo negro.png"}
          alt="Precision HelpDesk"
          style={{ height: 44, width: "auto", objectFit: "contain", flexShrink: 0 }}
        />
        <div style={{ minWidth: 0, display: "flex", alignItems: "center", gap: 10 }}>
          <span aria-hidden="true" style={{ width: 3, height: 30, borderRadius: 2, flexShrink: 0, background: `linear-gradient(180deg, ${T.orange}, #ffb347)` }} />
          <div style={{ minWidth: 0 }}>
            <h1 style={{ margin: 0, fontSize: FS.subtitulo, fontWeight: 800, letterSpacing: "-0.01em", lineHeight: 1.2, color: T.text }}>Monitor HelpDesk</h1>
            <p style={{ margin: "2px 0 0", fontSize: FS.secundario, color: T.textMuted }}>
              Centro de operaciones · {fechaTxt.charAt(0).toUpperCase() + fechaTxt.slice(1)}
            </p>
          </div>
        </div>
        {sistema && <Pastilla color={salud.color}>Sistema {salud.nivel}</Pastilla>}
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        {urgentes > 0 && <Pastilla color={ERROR}>{urgentes} urgente{urgentes !== 1 ? "s" : ""}</Pastilla>}
        {parcial && <Pastilla color={AVISO}>Datos parciales</Pastilla>}
        <span style={{ fontSize: FS.subtitulo, fontWeight: 800, fontVariantNumeric: "tabular-nums", padding: "0 4px" }}>{hora}</span>
        <select aria-label="Actualización automática" value={intervalo} onChange={(e) => onIntervalo(Number(e.target.value))} style={selector}>
          {INTERVALOS.map(i => <option key={i.valor} value={i.valor}>{i.etiqueta}</option>)}
        </select>
        <button type="button" onClick={onRefrescar} aria-label="Actualizar ahora" title="Actualizar ahora" style={botonIcono}>
          <RefreshCw size={16} className={cargando ? "mon-giro" : undefined} />
        </button>
        <button type="button" onClick={onJson} disabled={!sistema} aria-label="Exportar diagnóstico JSON" title="Exportar JSON" style={{ ...botonIcono, opacity: sistema ? 1 : 0.5 }}>
          <Download size={16} />
        </button>
        <button type="button" onClick={onCsv} disabled={!sistema} aria-label="Exportar diagnóstico CSV" title="Exportar CSV" style={{ ...botonTexto, opacity: sistema ? 1 : 0.5 }}>CSV</button>
        <button type="button" onClick={onPanel} aria-label="Volver al panel" style={botonTexto}>
          <ArrowLeft size={16} /> Panel
        </button>
        <button type="button" onClick={() => toggleDark(!dark)} aria-label={dark ? "Cambiar a modo claro" : "Cambiar a modo oscuro"} style={botonIcono}>
          {dark ? <Sun size={16} /> : <Moon size={16} />}
        </button>
        <button type="button" onClick={onPantalla} aria-label={pantallaCompleta ? "Salir de pantalla completa" : "Pantalla completa"} style={botonIcono}>
          {pantallaCompleta ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
        </button>
      </div>
    </header>
  );
}

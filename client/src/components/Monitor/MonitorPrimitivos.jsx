/**
 * MonitorPrimitivos.jsx — Bloques visuales reutilizables del Monitor HelpDesk.
 *
 * Pastilla (estado), Indicador (KPI), Panel (contenedor con cabecera y estado
 * vacío compacto), Barra (medidor horizontal), Dato (fila etiqueta/valor) y
 * EstadoVacio (mensaje corto cuando no hay registros; nunca un bloque vacío).
 *
 * @module client/components/Monitor/MonitorPrimitivos
 * @exports Pastilla, Indicador, Rotulo, Panel, Barra, Dato, EstadoVacio
 */
import { Inbox } from "lucide-react";
import Card from "../Card.jsx";
import { FS } from "../../utils/tipografia.js";
import { ERROR } from "./monitor-utils.js";

/** Pastilla de estado con punto de color. */
export function Pastilla({ color, children }) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 6, background: `${color}1f`, color, fontWeight: 700, fontSize: FS.secundario, padding: "3px 10px", borderRadius: 999, whiteSpace: "nowrap" }}>
      <span style={{ width: 7, height: 7, borderRadius: "50%", background: color }} />
      {children}
    </span>
  );
}

/**
 * Tarjeta KPI: el color solo indica algo cuando hay alerta (cifra y fondo).
 * En el resto el número va en tinta normal y el color queda en un punto junto al título.
 */
export function Indicador({ T, titulo, valor, color, sub, alerta }) {
  return (
    <Card T={T} style={{ minWidth: 0, background: alerta ? `${color}12` : T.surface }}>
      <div style={{ padding: "12px 14px" }}>
        <p style={{ margin: 0, display: "flex", alignItems: "flex-start", gap: 6, fontSize: FS.etiqueta, fontWeight: 700, lineHeight: 1.3, color: T.textMuted, textTransform: "uppercase", letterSpacing: "0.05em" }}>
          <span aria-hidden="true" style={{ width: 7, height: 7, marginTop: 3, borderRadius: "50%", background: color, flexShrink: 0 }} />
          <span>{titulo}</span>
        </p>
        <p style={{ margin: "6px 0 0", fontSize: FS.kpi, fontWeight: 800, lineHeight: 1.05, color: alerta ? color : T.text, fontVariantNumeric: "tabular-nums" }}>{valor}</p>
        {sub && <p style={{ margin: "5px 0 0", fontSize: FS.secundario, lineHeight: 1.35, color: T.textMuted, overflowWrap: "anywhere" }}>{sub}</p>}
      </div>
    </Card>
  );
}

/** Estado vacío compacto: una línea con icono y el motivo. Evita cajas altas vacías. */
export function EstadoVacio({ T, texto }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "10px 12px", borderRadius: 10, background: T.surfaceAlt, color: T.textMuted, fontSize: FS.secundario }}>
      <Inbox size={15} style={{ flexShrink: 0 }} />
      <span>{texto}</span>
    </div>
  );
}

/** Subtítulo de una sección dentro de un panel: rótulo en mayúsculas, sin color de acento. */
export function Rotulo({ T, children }) {
  return (
    <span style={{ fontSize: FS.secundario, fontWeight: 800, color: T.textMuted, textTransform: "uppercase", letterSpacing: "0.08em" }}>{children}</span>
  );
}

/**
 * Contenedor con cabecera, contador y contenido. El contador va como cifra
 * neutra (no como pastilla de color). Si `hayDatos` es false muestra `vacio`
 * en formato compacto; si hay `error`, el aviso.
 */
export function Panel({ T, titulo, icono, total, vacio, error, hayDatos = true, children, className = "", style }) {
  return (
    <Card T={T} className={className} style={{ display: "flex", flexDirection: "column", minWidth: 0, ...style }}>
      <Card.Header T={T} title={titulo} icon={icono} actions={total != null && (
        <span style={{ fontSize: FS.secundario, fontWeight: 700, color: T.textMuted, fontVariantNumeric: "tabular-nums", background: T.surfaceAlt, border: `1px solid ${T.border}`, padding: "1px 8px", borderRadius: 6 }}>{total}</span>
      )} />
      <div style={{ flex: 1, minHeight: 0, padding: 12, display: "flex", flexDirection: "column", gap: 8 }}>
        {error
          ? <p role="alert" style={{ margin: 0, padding: "10px 12px", borderRadius: 10, fontSize: FS.cuerpo, color: ERROR, background: `${ERROR}1a` }}>No disponible: {error}</p>
          : hayDatos ? children : <EstadoVacio T={T} texto={vacio} />}
      </div>
    </Card>
  );
}

/** Barra horizontal con etiqueta y valor. max ≤ 0 deja la barra en cero. */
export function Barra({ T, etiqueta, valor, max, color, extra = "" }) {
  const pct = max > 0 ? Math.min(100, Math.max(valor > 0 ? 4 : 0, Math.round((valor / max) * 100))) : 0;
  return (
    <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) auto", gap: "4px 10px", alignItems: "center" }}>
      <span className="mon-texto" style={{ fontSize: FS.cuerpo, fontWeight: 600, color: T.text }} title={etiqueta}>{etiqueta}</span>
      <span style={{ fontSize: FS.cuerpo, fontWeight: 800, color, fontVariantNumeric: "tabular-nums" }}>{valor}{extra}</span>
      <div style={{ gridColumn: "1 / -1", height: 6, borderRadius: 999, background: T.surfaceAlt, overflow: "hidden" }}>
        <div style={{ width: `${pct}%`, height: "100%", background: color, borderRadius: 999, transition: "width .6s" }} />
      </div>
    </div>
  );
}

/** Fila "etiqueta: valor" con separador punteado. El valor se ajusta sin desbordar. */
export function Dato({ T, etiqueta, valor }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 10, fontSize: FS.secundario, padding: "4px 0", borderBottom: `1px dashed ${T.border}` }}>
      <span style={{ color: T.textMuted, flexShrink: 0 }}>{etiqueta}</span>
      <span style={{ color: T.text, fontWeight: 700, fontVariantNumeric: "tabular-nums", textAlign: "right", minWidth: 0, overflowWrap: "anywhere" }}>{valor}</span>
    </div>
  );
}

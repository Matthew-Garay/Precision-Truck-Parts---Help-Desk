/**
 * MonitorBitacora.jsx — Bitácora de eventos del servidor.
 *
 * Contadores de errores y avisos del día (independientes del buffer), filtro
 * por nivel (Todos, ERROR, WARN, INFO) y listado compacto con nivel, módulo,
 * mensaje y antigüedad. Ocupa el ancho completo de la cuadrícula.
 *
 * @module client/components/Monitor/MonitorBitacora
 * @exports MonitorBitacora (default)
 */
import { ScrollText } from "lucide-react";
import { Panel, Pastilla } from "./MonitorPrimitivos.jsx";
import { AVISO, COLOR_NIVEL, ERROR, NEUTRO, OK, hace } from "./monitor-utils.js";
import { FS } from "../../utils/tipografia.js";

const NIVELES = ["TODOS", "ERROR", "WARN", "INFO"];

export default function MonitorBitacora({ T, eventos, alertas, filtro, onFiltro, ahora }) {
  const lista = (eventos ?? []).filter(e => filtro === "TODOS" || e.nivel === filtro);
  return (
    <Panel
      T={T}
      titulo="Bitácora de eventos"
      icono={<ScrollText size={15} />}
      acento={NEUTRO}
      total={lista.length}
      hayDatos={lista.length > 0}
      vacio={filtro === "TODOS" ? "Sin eventos registrados desde el último arranque" : `Sin eventos ${filtro} por ahora`}
      className="mon-completo"
    >
      {alertas && (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <Pastilla color={alertas.errores > 0 ? ERROR : OK}>Errores hoy: {alertas.errores}</Pastilla>
          <Pastilla color={alertas.advertencias > 0 ? AVISO : OK}>Avisos hoy: {alertas.advertencias}</Pastilla>
        </div>
      )}
      <div role="group" aria-label="Filtrar por nivel" style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        {NIVELES.map(n => (
          <button key={n} type="button" onClick={() => onFiltro(n)} aria-pressed={filtro === n}
            style={{ padding: "4px 10px", borderRadius: 999, fontSize: FS.secundario, fontWeight: 700, cursor: "pointer",
              border: `1px solid ${filtro === n ? T.orange : T.border}`, background: filtro === n ? `${T.orange}22` : "transparent", color: filtro === n ? T.orange : T.textMuted }}>
            {n === "TODOS" ? "Todos" : n}
          </button>
        ))}
      </div>
      <div style={{ maxHeight: 380, overflowY: "auto", display: "flex", flexDirection: "column", gap: 6 }}>
        {lista.map((e, i) => (
          <div key={`${e.fecha}-${i}`} style={{ display: "grid", gridTemplateColumns: "auto auto minmax(0,1fr) auto", gap: 10, alignItems: "center", padding: "7px 10px", borderRadius: 8, background: T.surfaceAlt }}>
            <Pastilla color={COLOR_NIVEL[e.nivel] ?? NEUTRO}>{e.nivel}</Pastilla>
            <span style={{ fontSize: FS.etiqueta, fontWeight: 700, color: T.textMuted, letterSpacing: "0.04em" }}>{e.modulo}</span>
            <span style={{ fontSize: FS.secundario, color: T.text, minWidth: 0, overflowWrap: "anywhere" }}>{e.mensaje}</span>
            <span style={{ fontSize: FS.etiqueta, color: T.textFaint, whiteSpace: "nowrap" }}>{hace(e.fecha, ahora)}</span>
          </div>
        ))}
      </div>
    </Panel>
  );
}

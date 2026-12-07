/**
 * MonitorActividad.jsx — Actividad del servidor con historial de 1 h o 24 h:
 * peticiones por minuto (área), tiempo p95 (línea discontinua) y errores
 * (barras), más las cifras del día.
 *
 * @module client/components/Monitor/MonitorActividad
 */
import { Activity } from "lucide-react";
import { Panel, SelectorRango } from "./MonitorPrimitivos.jsx";
import { GraficaArea } from "./Graficas.jsx";
import { AZUL, ERROR } from "./monitor-utils.js";
import { FS } from "../../utils/tipografia.js";

const horaCorta = (iso) => new Date(iso).toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit" });

/** Cinco marcas de tiempo repartidas sobre las muestras. */
export function marcasTiempo(muestras, cuantas = 5) {
  if (muestras.length < 2) return [];
  return Array.from({ length: cuantas }, (_, i) => horaCorta(muestras[Math.round((i / (cuantas - 1)) * (muestras.length - 1))].t));
}

function Leyenda({ T, color, texto, discontinua }) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: FS.secundario, color: T.textMuted }}>
      <i aria-hidden="true" style={{ width: 14, height: 0, borderTop: `2px ${discontinua ? "dashed" : "solid"} ${color}` }} />{texto}
    </span>
  );
}

export default function MonitorActividad({ T, sistema, historial, rango, onRango }) {
  const m = historial ?? [];
  const http = sistema?.http;
  const ultimoP95 = [...m].reverse().find(x => x.p95_ms != null)?.p95_ms;
  const p95 = ultimoP95 == null ? null : Math.round(ultimoP95); // las series de 24 h son promedios con decimales
  const cifras = [
    ["Peticiones hoy", http?.peticiones_hoy?.toLocaleString("es-MX") ?? "—"],
    ["Pico por minuto", http?.pico_min?.valor ? `${http.pico_min.valor} · ${horaCorta(http.pico_min.hora)}` : "—"],
    ["Tiempo medio · p95", `${http?.tiempo_promedio_ms ?? "—"} · ${p95 ?? "—"} ms`],
    ["Errores 4xx · 5xx", http ? `${http.errores_4xx} · ${http.errores_5xx}` : "—"],
  ];
  return (
    <Panel T={T} titulo="Actividad del servidor" icono={<Activity size={15} />} acento={T.orange} cuerpo={{ padding: 0 }}
      acciones={<SelectorRango T={T} valor={rango} onCambio={onRango} />}>
      <div style={{ padding: "10px 12px 6px" }}>
        <div style={{ display: "flex", gap: 14, flexWrap: "wrap", marginBottom: 6 }}>
          <Leyenda T={T} color={T.orange} texto="Peticiones por minuto" />
          <Leyenda T={T} color={AZUL} texto="Tiempo de respuesta p95" discontinua />
          <Leyenda T={T} color={ERROR} texto="Errores" />
        </div>
        <GraficaArea T={T} etiqueta={`Actividad de la última ${rango === "1h" ? "hora" : "jornada (24 h)"}`}
          etiquetasX={marcasTiempo(m)}
          series={[
            { valores: m.map(x => x.peticiones), color: T.orange, tipo: "area" },
            { valores: m.map(x => x.p95_ms), color: AZUL, tipo: "linea", discontinua: true },
            { valores: m.map(x => x.errores), color: ERROR, tipo: "barras" },
          ]} />
      </div>
      <div className="mon-cifras" style={{ borderTop: `1px solid ${T.border}` }}>
        {cifras.map(([k, v]) => (
          <div key={k} style={{ padding: "8px 12px", borderRight: `1px solid ${T.border}` }}>
            <span style={{ fontSize: FS.secundario, color: T.textMuted }}>{k}</span>
            <b style={{ display: "block", fontSize: FS.titulo, color: T.text, fontVariantNumeric: "tabular-nums" }}>{v}</b>
          </div>
        ))}
      </div>
    </Panel>
  );
}

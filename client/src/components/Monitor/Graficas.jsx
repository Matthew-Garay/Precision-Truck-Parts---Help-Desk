/**
 * Graficas.jsx — Gráficas SVG del Monitor del servidor (sin librerías).
 *
 * Chispa (mini-gráfica de línea), GraficaArea (varias series: área, línea o
 * barras), Barras (columnas) y Dona (partes de un total). Con menos de 2
 * valores muestran "Reuniendo datos…": el historial empieza vacío al arrancar.
 * Cada SVG lleva role="img" y un nombre con el último valor.
 *
 * @module client/components/Monitor/Graficas
 */
import { puntosSerie } from "./monitor-utils.js";
import { FS } from "../../utils/tipografia.js";

const ultimo = (valores) => [...valores].reverse().find(v => typeof v === "number");
const hayDatos = (valores) => valores.filter(v => typeof v === "number").length >= 2;

function Reuniendo({ T, alto }) {
  return (
    <div style={{ height: alto, display: "flex", alignItems: "center", fontSize: FS.secundario, color: T.textFaint }}>
      Reuniendo datos…
    </div>
  );
}

/** Mini-gráfica de línea con relleno suave. */
export function Chispa({ T, valores = [], color, alto = 22, ancho = 200, max, relleno = true, etiqueta = "Serie", unidad = "" }) {
  if (!hayDatos(valores)) return <Reuniendo T={T} alto={alto} />;
  const pts = puntosSerie(valores, ancho, alto, max);
  return (
    <svg role="img" aria-label={`${etiqueta}: último valor ${ultimo(valores)}${unidad ? ` ${unidad}` : ""}`}
      viewBox={`0 0 ${ancho} ${alto}`} width="100%" height={alto} preserveAspectRatio="none" style={{ display: "block" }}>
      {relleno && <polygon points={`0,${alto} ${pts} ${ancho},${alto}`} fill={color} opacity="0.12" />}
      <polyline points={pts} fill="none" stroke={color} strokeWidth="1.6" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/**
 * Varias series sobre los mismos ejes. series: [{ valores, color, tipo: "area"|"linea"|"barras", max?, discontinua? }].
 * etiquetasX: textos bajo el eje (se reparten a lo ancho).
 */
export function GraficaArea({ T, series = [], etiquetasX = [], alto = 130, etiqueta = "Gráfica" }) {
  const ancho = 600;
  if (!series.some(s => hayDatos(s.valores ?? []))) return <Reuniendo T={T} alto={alto} />;
  return (
    <div>
      <svg role="img" aria-label={etiqueta} viewBox={`0 0 ${ancho} ${alto}`} width="100%" height={alto} preserveAspectRatio="none" style={{ display: "block" }}>
        {[0.25, 0.5, 0.75].map(f => <line key={f} x1="0" x2={ancho} y1={alto * f} y2={alto * f} stroke={T.border} strokeWidth="1" vectorEffect="non-scaling-stroke" />)}
        {series.map((s, i) => {
          const v = s.valores ?? [];
          if (s.tipo === "barras") {
            const tope = s.max ?? Math.max(1, ...v.filter(x => typeof x === "number"));
            const w = ancho / Math.max(1, v.length);
            return v.map((x, j) => (x > 0
              ? <rect key={`${i}-${j}`} x={j * w + w * 0.2} width={Math.max(1, w * 0.6)} y={alto - (x / tope) * alto * 0.35} height={(x / tope) * alto * 0.35} fill={s.color} />
              : null));
          }
          const pts = puntosSerie(v, ancho, alto, s.max);
          return (
            <g key={i}>
              {s.tipo === "area" && <polygon points={`0,${alto} ${pts} ${ancho},${alto}`} fill={s.color} opacity="0.14" />}
              <polyline points={pts} fill="none" stroke={s.color} strokeWidth="2" strokeDasharray={s.discontinua ? "5 4" : undefined} vectorEffect="non-scaling-stroke" />
            </g>
          );
        })}
      </svg>
      {etiquetasX.length > 0 && (
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: FS.etiqueta, color: T.textFaint, paddingTop: 3, fontVariantNumeric: "tabular-nums" }}>
          {etiquetasX.map((e, i) => <span key={i}>{e}</span>)}
        </div>
      )}
    </div>
  );
}

/** Columnas (por ejemplo, accesos por hora). */
export function Barras({ T, valores = [], color, alto = 70, etiquetasX = [], etiqueta = "Barras" }) {
  const tope = Math.max(1, ...valores);
  return (
    <div>
      <div role="img" aria-label={`${etiqueta}: ${valores.reduce((a, b) => a + b, 0)} en total`}
        style={{ display: "flex", alignItems: "flex-end", gap: 3, height: alto }}>
        {valores.map((v, i) => (
          <span key={i} title={String(v)}
            style={{ flex: 1, height: `${v > 0 ? Math.max(4, (v / tope) * 100) : 0}%`, background: color, borderRadius: "2px 2px 0 0", opacity: 0.85 }} />
        ))}
      </div>
      {etiquetasX.length > 0 && (
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: FS.etiqueta, color: T.textFaint, paddingTop: 3, fontVariantNumeric: "tabular-nums" }}>
          {etiquetasX.map((e, i) => <span key={i}>{e}</span>)}
        </div>
      )}
    </div>
  );
}

/** Dona con leyenda a la derecha. partes: [{ valor, color, etiqueta }]. */
export function Dona({ T, partes = [], tamano = 70, etiqueta = "Distribución", formato = (v) => v }) {
  const total = partes.reduce((a, p) => a + p.valor, 0);
  const R = 15.9, C = 2 * Math.PI * R;
  let acumulado = 0;
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
      <svg role="img" aria-label={`${etiqueta}: ${partes.map(p => `${p.etiqueta} ${formato(p.valor)}`).join(", ")}`}
        viewBox="0 0 42 42" width={tamano} height={tamano} style={{ flexShrink: 0 }}>
        <circle cx="21" cy="21" r={R} fill="none" stroke={T.border} strokeWidth="6" />
        {total > 0 && partes.map((p, i) => {
          const largo = (p.valor / total) * C;
          const el = <circle key={i} cx="21" cy="21" r={R} fill="none" stroke={p.color} strokeWidth="6"
            strokeDasharray={`${largo} ${C - largo}`} strokeDashoffset={-acumulado} transform="rotate(-90 21 21)" />;
          acumulado += largo;
          return el;
        })}
      </svg>
      <div style={{ display: "flex", flexDirection: "column", gap: 3, fontSize: FS.secundario, color: T.text, minWidth: 0 }}>
        {partes.map(p => (
          <span key={p.etiqueta} style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <i aria-hidden="true" style={{ width: 8, height: 8, borderRadius: 2, background: p.color, flexShrink: 0 }} />
            <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.etiqueta}</span>
            <span style={{ marginLeft: "auto", color: T.textMuted, fontVariantNumeric: "tabular-nums" }}>{formato(p.valor)}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

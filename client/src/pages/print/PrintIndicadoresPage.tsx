/**
 * PrintIndicadoresPage.tsx — Reporte mensual de indicadores para dirección.
 *
 * Página /print/indicadores?mes=AAAA-MM (se abre desde el Dashboard del
 * administrador). Datos: GET /api/tickets/indicadores.
 *
 * Estructura (hoja carta horizontal):
 *   - Cifras clave del mes con su comparación contra el mes anterior.
 *   - Tickets por mes y tiempo promedio de resolución (12 meses, meta marcada).
 *   - Ranking por categoría, sucursal, consumo de insumos y los más usados.
 *   - Cifras de los últimos 12 meses.
 *
 * Diseño: sin cajas dentro de cajas; bloques separados por una línea fina y
 * un título. El mes elegido se resalta en naranja corporativo; el resto, en gris.
 *
 * @module client/pages/print/PrintIndicadoresPage
 */
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { apiFetch } from "../../services/api-client.js";
import { mesAnio, hoyISO } from "../../utils/fechas.js";
import { PageHeader, PageFooter, PageSize, nowFechaGen, LoadingPrint, ErrorPrint } from "../../components/PrintShared.tsx";
import "../../components/print/print-report.css";

interface MesTendencia {
  mes: string; tickets: number; resueltos: number; no_resueltos: number; cancelados: number; abiertos: number;
  horas_promedio: number | null; pct_meta: number | null; calificacion: number | null; piezas: number;
}
interface Indicadores {
  mes: string; meta_horas: number;
  resumen: MesTendencia & { anterior?: MesTendencia };
  tendencia: MesTendencia[];
  por_categoria: { nombre: string; tickets: number }[];
  por_sucursal: { nombre: string; tickets: number }[];
  consumo_sucursal: { nombre: string; piezas: number }[];
  top_insumos: { nombre: string; piezas: number }[];
}

const NARANJA = "#f47920";   // mes elegido y dato destacado
const BASE    = "#c5ccd6";   // resto de barras
const TINTA   = "#1d1d1b";
const TENUE   = "#5b6472";
const LINEA   = "#e6e9ef";

const nowISOmes = () => hoyISO().slice(0, 7);
const horasTxt = (h: number | null) => h == null ? "—" : h < 24 ? `${h.toFixed(1)} h` : `${(h / 24).toFixed(1)} días`;

/** Diferencia con el mes anterior, en palabras (mejor / peor), no solo por color. */
function cambio(actual: number | null, antes: number | null | undefined, unidad = "", menorEsMejor = false) {
  if (actual == null || antes == null) return "";
  const d = Math.round((actual - antes) * 10) / 10;
  if (d === 0) return "igual que el mes anterior";
  const mejor = menorEsMejor ? d < 0 : d > 0;
  return `${d > 0 ? "+" : ""}${d}${unidad} vs mes anterior${menorEsMejor || unidad === "%" ? (mejor ? " (mejor)" : " (peor)") : ""}`;
}

/** Cifra clave: número grande, etiqueta arriba y detalle abajo; una línea superior de acento. */
function Metrica({ etiqueta, valor, detalle }: { etiqueta: string; valor: React.ReactNode; detalle?: string }) {
  return (
    <div style={{ borderTop: `2px solid ${TINTA}`, paddingTop: 6, minWidth: 0 }}>
      <div style={{ fontSize: "7.5pt", fontWeight: 700, letterSpacing: "0.05em", textTransform: "uppercase", color: TENUE, lineHeight: 1.3 }}>{etiqueta}</div>
      <div style={{ fontSize: "20pt", fontWeight: 800, color: TINTA, lineHeight: 1.15, marginTop: 2, fontVariantNumeric: "tabular-nums" }}>{valor}</div>
      {detalle && <div style={{ fontSize: "7.5pt", color: TENUE, marginTop: 3, lineHeight: 1.35 }}>{detalle}</div>}
    </div>
  );
}

/** Bloque con título y nota; separado del resto por la propia jerarquía, sin caja. */
function Bloque({ titulo, nota, children }: { titulo: string; nota?: string; children: React.ReactNode }) {
  return (
    <section style={{ minWidth: 0 }}>
      <h2 style={{ margin: 0, fontSize: "8.5pt", fontWeight: 800, letterSpacing: "0.04em", textTransform: "uppercase", color: TINTA }}>{titulo}</h2>
      {nota && <p style={{ margin: "2px 0 0", fontSize: "7.5pt", color: TENUE }}>{nota}</p>}
      <div style={{ marginTop: 8 }}>{children}</div>
    </section>
  );
}

/** Barras verticales de 12 meses. `linea` dibuja la meta como referencia punteada. */
function BarrasMes({ datos, valor, formato, actual, linea, alto = 150 }: {
  datos: MesTendencia[]; valor: (m: MesTendencia) => number | null; formato: (v: number) => string;
  actual: string; linea?: { valor: number; etiqueta: string }; alto?: number;
}) {
  const vals = datos.map(valor);
  const max = Math.max(1, linea?.valor ?? 0, ...vals.map(v => v ?? 0)) * 1.2;
  const ancho = 100 / datos.length;
  const pct = (v: number) => (v / max) * 100;
  // Barras en SVG estirado; textos en HTML (dentro de un SVG estirado las letras se deforman).
  return (
    <div role="img" aria-label="Gráfica por mes" style={{ width: "100%" }}>
      <div style={{ position: "relative", height: alto }}>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", display: "block" }}>
          <line x1="0" x2="100" y1="100" y2="100" stroke={LINEA} strokeWidth="1" vectorEffect="non-scaling-stroke" />
          {datos.map((m, i) => {
            const v = vals[i];
            const h = v ? pct(v) : 0;
            return (
              <g key={m.mes}>
                <title>{`${mesAnio(m.mes)}: ${v == null ? "sin datos" : formato(v)}`}</title>
                {h > 0 && <rect x={i * ancho + ancho * 0.2} y={100 - h} width={ancho * 0.6} height={h} fill={m.mes === actual ? NARANJA : BASE} />}
              </g>
            );
          })}
          {linea && (
            <line x1="0" x2="100" y1={100 - pct(linea.valor)} y2={100 - pct(linea.valor)} stroke={TINTA} strokeWidth="1" strokeDasharray="4 3" vectorEffect="non-scaling-stroke" />
          )}
        </svg>
        {datos.map((m, i) => {
          const v = vals[i];
          if (v == null || v === 0 && m.mes !== actual) return null;
          return (
            <span key={m.mes} style={{ position: "absolute", left: `${i * ancho}%`, width: `${ancho}%`, bottom: `${Math.min(92, pct(v))}%`,
              textAlign: "center", fontSize: "7pt", fontWeight: m.mes === actual ? 800 : 600, color: m.mes === actual ? NARANJA : TENUE, paddingBottom: 2 }}>{formato(v)}</span>
          );
        })}
        {linea && (
          <span style={{ position: "absolute", right: 0, bottom: `${pct(linea.valor)}%`, fontSize: "7pt", color: TINTA, paddingBottom: 2, background: "#fff", paddingLeft: 4 }}>{linea.etiqueta}</span>
        )}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: `repeat(${datos.length}, 1fr)`, marginTop: 4, borderTop: `1px solid ${LINEA}`, paddingTop: 3 }}>
        {datos.map(m => (
          <span key={m.mes} style={{ textAlign: "center", fontSize: "7pt", color: m.mes === actual ? NARANJA : TENUE, fontWeight: m.mes === actual ? 800 : 500, fontVariantNumeric: "tabular-nums" }}>
            {m.mes.slice(5)}/{m.mes.slice(2, 4)}
          </span>
        ))}
      </div>
    </div>
  );
}

/** Ranking horizontal: nombre completo (se ajusta en varias líneas), barra fina y valor. */
function Ranking({ filas, unidad, vacio }: { filas: { nombre: string; valor: number }[]; unidad: string; vacio: string }) {
  if (!filas.length) return <p style={{ margin: 0, fontSize: "8pt", color: TENUE }}>{vacio}</p>;
  const lista = filas.slice(0, 6);
  const max = Math.max(...lista.map(f => f.valor), 1);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
      {lista.map(f => (
        <div key={f.nombre} title={`${f.nombre}: ${f.valor} ${unidad}`}
          style={{ display: "grid", gridTemplateColumns: "1fr 64px 36px", alignItems: "center", gap: 8, fontSize: "8pt" }}>
          <span style={{ color: TINTA, lineHeight: 1.25, wordBreak: "break-word" }}>{f.nombre}</span>
          <span style={{ height: 6, background: LINEA, borderRadius: 3 }}>
            <span style={{ display: "block", height: 6, width: `${(f.valor / max) * 100}%`, background: BASE, borderRadius: 3 }} />
          </span>
          <span style={{ textAlign: "right", fontWeight: 700, color: TINTA, fontVariantNumeric: "tabular-nums" }}>{f.valor}</span>
        </div>
      ))}
      {filas.length > 6 && <span style={{ fontSize: "7.5pt", color: TENUE }}>y {filas.length - 6} más</span>}
    </div>
  );
}

export default function PrintIndicadoresPage() {
  const [params, setParams] = useSearchParams();
  const mes = /^\d{4}-\d{2}$/.test(params.get("mes") || "") ? String(params.get("mes")) : nowISOmes();
  const [datos, setDatos] = useState<Indicadores | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const prev = document.body.style.backgroundColor;
    document.body.style.backgroundColor = "#ffffff";
    return () => { document.body.style.backgroundColor = prev; };
  }, []);

  useEffect(() => {
    let vivo = true;
    setDatos(null); setError("");
    apiFetch(`/api/tickets/indicadores?mes=${encodeURIComponent(mes)}`)
      .then(async r => {
        const d = await r.json().catch(() => ({}));
        if (!vivo) return;
        if (!r.ok) setError(d?.error || "No se pudieron cargar los indicadores.");
        else setDatos(d);
      })
      .catch((e: Error) => { if (vivo) setError(e.message || "No se pudieron cargar los indicadores."); });
    return () => { vivo = false; };
  }, [mes]);

  if (error) return <ErrorPrint message={error} />;
  if (!datos) return <LoadingPrint />;

  const r = datos.resumen, a = r.anterior;
  const cerrados = r.resueltos + r.no_resueltos;
  const fechaGen = nowFechaGen();
  const comparaciones = [
    a && `Tickets: ${cambio(r.tickets, a.tickets)}`,
    a && a.pct_meta != null && r.pct_meta != null && `Meta: ${cambio(r.pct_meta, a.pct_meta, "%")}`,
    a && a.horas_promedio != null && r.horas_promedio != null && `Tiempo: ${cambio(r.horas_promedio, a.horas_promedio, " h", true)}`,
    a && `Piezas: ${cambio(r.piezas, a.piezas)}`,
    r.abiertos ? `${r.abiertos} ticket${r.abiertos !== 1 ? "s" : ""} del mes siguen abiertos` : "",
  ].filter(Boolean).join("  ·  ");

  return (
    <>
      <div className="pr-toolbar">
        <span className="pr-toolbar-title">Vista previa — Indicadores de {mesAnio(mes)}</span>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <label style={{ fontSize: 12, color: "#fff", display: "flex", gap: 6, alignItems: "center" }}>
            Mes
            <input type="month" value={mes} max={nowISOmes()}
              onChange={e => e.target.value && setParams({ mes: e.target.value })}
              style={{ padding: "4px 6px", borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 12 }} />
          </label>
          <button className="pr-btn pr-btn--outline" onClick={() => window.close()}>Cerrar</button>
          <button className="pr-btn pr-btn--primary" onClick={() => window.print()}>🖨  Imprimir / Guardar PDF</button>
        </div>
      </div>

      <div className="pr-root pr-landscape" data-ready="true" style={{ background: "#ffffff" }}>
        <PageSize landscape />
        <div className="pr-content" style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <PageHeader titulo="Indicadores mensuales" subtitulo="Soporte Técnico · Reporte para dirección" destacado logoSrc="/assets/img/log.png"
            metaRows={[{ label: "Periodo", value: mesAnio(mes), mono: true }, { label: "Generado", value: fechaGen }]} />

          <div style={{ display: "grid", gridTemplateColumns: "repeat(6, minmax(0, 1fr))", gap: 16 }}>
            <Metrica etiqueta="Tickets levantados" valor={r.tickets} />
            <Metrica etiqueta="Resueltos" valor={r.resueltos} detalle={cerrados ? `de ${cerrados} cerrados` : undefined} />
            <Metrica etiqueta={`Dentro de la meta (${datos.meta_horas / 24} días)`} valor={r.pct_meta == null ? "—" : `${r.pct_meta}%`} />
            <Metrica etiqueta="Tiempo prom. de resolución" valor={horasTxt(r.horas_promedio)} />
            <Metrica etiqueta="Calificación promedio" valor={r.calificacion == null ? "—" : `${r.calificacion} / 5`} />
            <Metrica etiqueta="Piezas de insumos entregadas" valor={r.piezas} />
          </div>
          {comparaciones && <p style={{ margin: "-8px 0 0", fontSize: "8pt", color: TENUE }}>{comparaciones}</p>}

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 32 }}>
            <Bloque titulo="Tickets levantados por mes" nota="Mes elegido en naranja">
              <BarrasMes datos={datos.tendencia} valor={m => m.tickets} formato={v => String(v)} actual={mes} />
            </Bloque>
            <Bloque titulo="Tiempo promedio de resolución" nota={`Línea punteada: meta de ${datos.meta_horas} h`}>
              <BarrasMes datos={datos.tendencia} valor={m => m.horas_promedio} formato={v => `${v.toFixed(1)} h`} actual={mes}
                linea={{ valor: datos.meta_horas, etiqueta: `Meta ${datos.meta_horas} h` }} />
            </Bloque>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 28 }}>
            <Bloque titulo="Tickets por categoría">
              <Ranking filas={datos.por_categoria.map(x => ({ nombre: x.nombre, valor: x.tickets }))} unidad="tickets" vacio="Sin tickets este mes." />
            </Bloque>
            <Bloque titulo="Tickets por sucursal">
              <Ranking filas={datos.por_sucursal.map(x => ({ nombre: x.nombre, valor: x.tickets }))} unidad="tickets" vacio="Sin tickets este mes." />
            </Bloque>
            <Bloque titulo="Consumo de insumos por sucursal" nota="Piezas">
              <Ranking filas={datos.consumo_sucursal.map(x => ({ nombre: x.nombre, valor: x.piezas }))} unidad="piezas" vacio="Sin salidas de insumos este mes." />
            </Bloque>
            <Bloque titulo="Insumos más usados" nota="Piezas">
              <Ranking filas={datos.top_insumos.map(x => ({ nombre: x.nombre, valor: x.piezas }))} unidad="piezas" vacio="Sin salidas de insumos este mes." />
            </Bloque>
          </div>

          <Bloque titulo="Cifras de los últimos 12 meses">
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "8pt", fontVariantNumeric: "tabular-nums" }}>
              <thead>
                <tr style={{ background: "#f4f5f7" }}>
                  {["Mes", "Tickets", "Resueltos", "No resueltos", "Cancelados", "Abiertos", "Tiempo prom.", "En meta", "Calificación", "Piezas"].map(h =>
                    <th key={h} style={{ textAlign: h === "Mes" ? "left" : "right", padding: "5px 8px", fontSize: "7pt", fontWeight: 700, letterSpacing: "0.04em", textTransform: "uppercase", color: TENUE, borderBottom: `1px solid ${TINTA}` }}>{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {datos.tendencia.map(m => {
                  const actual = m.mes === mes;
                  return (
                    <tr key={m.mes} style={{ background: actual ? "#fff4ec" : "transparent", fontWeight: actual ? 700 : 400, color: TINTA }}>
                      <td style={{ padding: "4px 8px", borderBottom: `1px solid ${LINEA}` }}>{mesAnio(m.mes)}</td>
                      {[m.tickets, m.resueltos, m.no_resueltos, m.cancelados, m.abiertos, horasTxt(m.horas_promedio),
                        m.pct_meta == null ? "—" : `${m.pct_meta}%`, m.calificacion == null ? "—" : m.calificacion, m.piezas]
                        .map((v, i) => <td key={i} style={{ padding: "4px 8px", textAlign: "right", borderBottom: `1px solid ${LINEA}` }}>{v}</td>)}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Bloque>

          <p style={{ margin: 0, fontSize: "7.5pt", color: TENUE, lineHeight: 1.45 }}>
            Los tickets cuentan en el mes en que se levantaron; el tiempo de resolución, la meta y la calificación, en el mes en que se resolvieron.
            Piezas = insumos que salieron del inventario (salidas internas y solicitudes aceptadas; las salidas anuladas no cuentan).
          </p>
        </div>
        <PageFooter right={`Indicadores ${mesAnio(mes)} · ${fechaGen}`} logoSrc="/assets/img/log.png" />
      </div>
    </>
  );
}

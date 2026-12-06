/**
 * monitor-utils.js — Constantes, colores, formatos y CSV del Monitor HelpDesk.
 *
 * Funciones puras sin React: los componentes del monitor las importan para
 * colorear métricas según umbrales, formatear tiempos y exportar diagnósticos.
 *
 * Paleta: ámbar de marca (T.orange) para acentos y alertas clave; azul y
 * morado para métricas del sistema; verde, ámbar y rojo sólo para estados
 * operativos y umbrales.
 *
 * @module client/components/Monitor/monitor-utils
 * @exports constantes, colores, formatos, saludGlobal, construirCsv, descargar, ESTILOS_MONITOR
 */

export const SLA_MIN = 2880;     // 48 h, en minutos
export const AVISO_MIN = 2790;   // 46.5 h, en minutos
export const RESALTE_MS = 20 * 1000;

/** Intervalos de auto-refresco del monitor. valor 0 = manual. */
export const INTERVALOS = [
  { valor: 0,     etiqueta: "Manual" },
  { valor: 10000, etiqueta: "10 s" },
  { valor: 30000, etiqueta: "30 s" },
  { valor: 60000, etiqueta: "60 s" },
];

export const EVENTOS_INC = ["ticket:nuevo", "ticket:actualizado", "ticket:en_atencion", "ticket:confirmado", "ticket:cancelado", "ticket:sla_warning"];
export const EVENTOS_SOL = ["solicitud:nueva", "solicitud:actualizada"];

export const OK     = "#16a34a";
export const AVISO  = "#d97706";
export const ERROR  = "#dc2626";
export const NEUTRO = "#64748B";
export const AZUL   = "#2563eb";
export const MORADO = "#7c3aed";

const PRIORIDAD = {
  Urgente: { rank: 0, color: "#dc2626" },
  Alta:    { rank: 1, color: "#ea580c" },
  Media:   { rank: 2, color: "#ca8a04" },
  Baja:    { rank: 3, color: "#16a34a" },
};
/** Color y orden de una prioridad. Desconocida se trata como Media. */
export const prioridadDe = (p) => PRIORIDAD[p] ?? PRIORIDAD.Media;

export const COLOR_NIVEL = { ERROR, WARN: AVISO, INFO: AZUL };

/** Semáforo de uso: verde < 70 %, ámbar < 85 %, rojo ≥ 85 %. */
export const colorUso = (p) => (p == null ? NEUTRO : p >= 85 ? ERROR : p >= 70 ? AVISO : OK);
/** Semáforo de latencia en ms. */
export const colorLatencia = (ms) => (ms == null ? NEUTRO : ms < 200 ? OK : ms < 500 ? AVISO : ERROR);
/** Cumplimiento SLA: verde ≥ 90 %, ámbar ≥ 75 %, rojo debajo. */
export const colorCumplimiento = (p) => (p == null ? NEUTRO : p >= 90 ? OK : p >= 75 ? AVISO : ERROR);

const n1 = (v) => String(Math.round(v * 10) / 10);

/**
 * Puntos "x,y x,y" para un <polyline> de ancho × alto. Los null se saltan;
 * un solo valor da una línea plana; max por defecto es el mayor (mínimo 1).
 */
export function puntosSerie(valores, ancho, alto, max) {
  const tope = max ?? Math.max(1, ...valores.filter(v => typeof v === "number"));
  const y = (v) => n1(alto - (Math.min(v, tope) / tope) * alto);
  const nums = valores.filter(v => typeof v === "number");
  if (nums.length === 1) return `0,${y(nums[0])} ${n1(ancho)},${y(nums[0])}`;
  const paso = valores.length > 1 ? ancho / (valores.length - 1) : 0;
  return valores.map((v, i) => (typeof v === "number" ? `${n1(i * paso)},${y(v)}` : null)).filter(Boolean).join(" ");
}

/** Convierte una fecha MySQL ("YYYY-MM-DD HH:MM:SS") o ISO a milisegundos. */
export const aMs = (fecha) => {
  if (!fecha) return NaN;
  const s = String(fecha);
  return new Date(/^\d{4}-\d{2}-\d{2} /.test(s) ? s.replace(" ", "T") : fecha).getTime();
};

/** Estado SLA a partir de los minutos abiertos. */
export function estadoSlaMin(min) {
  if (min > SLA_MIN) return "vencido";
  if (min >= AVISO_MIN) return "por_vencer";
  return "normal";
}
export const COLOR_SLA = { vencido: ERROR, por_vencer: AVISO, normal: OK };

/** "hace 2 h 15 min" a partir de una fecha. */
export function hace(fecha, ahora) {
  const t = aMs(fecha);
  if (Number.isNaN(t)) return "";
  const min = Math.max(0, Math.floor((ahora - t) / 60000));
  if (min < 60) return `hace ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `hace ${h} h ${min % 60} min`;
  return `hace ${Math.floor(h / 24)} d ${h % 24} h`;
}

/** Segundos → "3 d 4 h" / "2 h 5 min" / "9 min". */
export function duracion(s) {
  if (s == null) return "—";
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  if (d > 0) return `${d} d ${h} h`;
  if (h > 0) return `${h} h ${m} min`;
  return `${m} min`;
}

/** Salud global a partir de servicios, base de datos, SLA vencidos y disco. */
export function saludGlobal(sistema, vencidos) {
  const srv = sistema?.servicios ?? [];
  const db = srv.find(s => s.clave === "base_datos");
  if (db?.estado === "error") return { nivel: "Crítico", color: ERROR };
  const fallas = srv.filter(s => s.estado === "error").length;
  const disco = sistema?.recursos?.disco?.usado_pct ?? 0;
  if (fallas > 0 || vencidos > 0 || disco >= 90) return { nivel: "Degradado", color: AVISO };
  return { nivel: "Operativo", color: OK };
}

/** Descarga un texto como archivo. */
export function descargar(nombre, tipo, contenido) {
  const blob = new Blob([contenido], { type: tipo });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nombre;
  a.click();
  URL.revokeObjectURL(url);
}

const celdaCsv = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;

/** CSV con secciones: servicios, incidencias abiertas y eventos recientes. BOM UTF-8 incluido. */
export function construirCsv(sistema) {
  const filas = [];
  filas.push(["SERVICIOS"]);
  filas.push(["servicio", "estado", "latencia_ms", "detalle"]);
  (sistema.servicios ?? []).forEach(s => filas.push([s.nombre, s.estado, s.ms, s.detalle]));
  filas.push([]);
  filas.push(["INCIDENCIAS ABIERTAS"]);
  filas.push(["folio", "titulo", "prioridad", "solicitante", "tecnico", "minutos_abiertos"]);
  (sistema.operacion?.incidencias_abiertas ?? []).forEach(t =>
    filas.push([t.folio_ticket, t.titulo, t.prioridad, t.solicitante, t.tecnico ?? "Sin asignar", t.minutos_abierto]));
  filas.push([]);
  filas.push(["EVENTOS"]);
  filas.push(["fecha", "nivel", "modulo", "mensaje"]);
  (sistema.eventos ?? []).forEach(e => filas.push([e.fecha, e.nivel, e.modulo, e.mensaje]));
  return "﻿" + filas.map(f => f.map(celdaCsv).join(",")).join("\r\n");
}

/**
 * CSS del monitor del servidor: barra, semáforo, cuerpo con lateral fijo de
 * 280 px y renglones de ficha. Bajo 1100 px todo pasa a una columna.
 */
export const ESTILOS_MONITOR = `
.mon-barra{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
.mon-barra-izq,.mon-barra-der{display:flex;align-items:center;gap:10px;flex-wrap:wrap;min-width:0}
.mon-sem{display:grid;grid-template-columns:repeat(2,minmax(0,1fr))}
@media (min-width:640px){.mon-sem{grid-template-columns:repeat(4,minmax(0,1fr))}}
@media (min-width:1280px){.mon-sem{grid-template-columns:repeat(8,minmax(0,1fr))}}
.mon-cuerpo{display:grid;grid-template-columns:minmax(0,1fr);gap:14px;align-items:start}
@media (min-width:1100px){.mon-cuerpo{grid-template-columns:minmax(0,1fr) 280px}.mon-lateral{position:sticky;top:12px}}
.mon-col{display:flex;flex-direction:column;gap:14px;min-width:0}
.mon-dos,.mon-tres{display:grid;grid-template-columns:minmax(0,1fr);gap:14px;align-items:stretch}
@media (min-width:900px){.mon-dos{grid-template-columns:repeat(2,minmax(0,1fr))}.mon-tres{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media (min-width:1400px){.mon-tres{grid-template-columns:repeat(3,minmax(0,1fr))}}
.mon-fila{display:grid;grid-template-columns:minmax(90px,130px) minmax(0,1fr) auto 64px;gap:10px;align-items:center;padding:7px 12px}
.mon-fila:last-child{border-bottom:0 !important}
@media (max-width:639px){.mon-fila{grid-template-columns:minmax(0,1fr) auto;row-gap:4px}.mon-fila>:nth-child(2){grid-column:1 / -1;grid-row:2}}
.mon-cifras{display:grid;grid-template-columns:repeat(2,minmax(0,1fr))}
@media (min-width:640px){.mon-cifras{grid-template-columns:repeat(4,minmax(0,1fr))}}
.mon-tabla-wrap{overflow-x:auto}
.mon-texto{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mon-giro{animation:mon-giro .9s linear infinite}
@keyframes mon-giro{to{transform:rotate(360deg)}}
@media (prefers-reduced-motion:reduce){.mon-giro{animation:none}}
`;

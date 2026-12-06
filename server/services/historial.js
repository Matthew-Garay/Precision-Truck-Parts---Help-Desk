/**
 * historial.js — Historial del monitor del servidor, en memoria.
 *
 * Cada minuto guarda una muestra (CPU, RAM, memoria de Node, retraso del event
 * loop, peticiones, errores, p95, personas en línea, latencia y consultas/s de
 * MySQL) en un arreglo circular de 1 440 muestras (24 h). Se pierde al
 * reiniciar el servidor (decisión aceptada en el diseño).
 *
 * @module server/services/historial
 */
import os from "os";
import { monitorEventLoopDelay } from "perf_hooks";
import pool from "../config/db.js";
import { tomarMinuto } from "./telemetria.js";

/** Arreglo circular con tope; todas() devuelve en orden cronológico. */
export function crearHistorial(capacidad = 1440) {
  const datos = [];
  return {
    agregar(m) { datos.push(m); if (datos.length > capacidad) datos.shift(); },
    todas() { return [...datos]; },
  };
}

/** Promedia los campos numéricos por bloques de `cada` muestras; `t` = el último del bloque. */
export function promediar(muestras, cada = 5) {
  const salida = [];
  for (let i = 0; i < muestras.length; i += cada) {
    const bloque = muestras.slice(i, i + cada);
    const m = { t: bloque[bloque.length - 1].t };
    for (const k of Object.keys(bloque[0])) {
      if (k === "t") continue;
      const nums = bloque.map(x => x[k]).filter(v => typeof v === "number");
      m[k] = nums.length ? Math.round((nums.reduce((a, b) => a + b, 0) / nums.length) * 10) / 10 : null;
    }
    salida.push(m);
  }
  return salida;
}

// ── CPU: una sola fuente (antes dos lectores se pisaban la lectura anterior) ──
let cpuPrevia = os.cpus().map(c => c.times);
let ultimaCpu = { total_pct: null, nucleos: [] };

/** Uso de CPU total y por núcleo desde la lectura anterior. */
export function leerCpu() {
  const ahora = os.cpus().map(c => c.times);
  let sumTotal = 0, sumIdle = 0;
  const nucleos = ahora.map((t, i) => {
    const p = cpuPrevia[i] ?? t;
    const total = Object.values(t).reduce((a, b) => a + b, 0) - Object.values(p).reduce((a, b) => a + b, 0);
    const idle = t.idle - p.idle;
    sumTotal += total; sumIdle += idle;
    return total > 0 ? Math.round((1 - idle / total) * 100) : null;
  });
  cpuPrevia = ahora;
  ultimaCpu = { total_pct: sumTotal > 0 ? Math.round((1 - sumIdle / sumTotal) * 100) : null, nucleos };
  return ultimaCpu;
}
/** Última lectura de CPU (la hace el muestreo; el monitor no vuelve a leer). */
export const cpuActual = () => ultimaCpu;

// ── Muestreo ──
const historial = crearHistorial(1440);
const loop = monitorEventLoopDelay({ resolution: 20 });
let preguntasPrevias = null; // { valor, ms } de Questions de MySQL

export const ultimaMuestra = () => historial.todas().at(-1) ?? null;

/** 1h: últimas 60 muestras de 1 min; 24h: promedios de 5 min (288 puntos). */
export function serie(rango) {
  const todas = historial.todas();
  return rango === "1h" ? todas.slice(-60) : promediar(todas, 5);
}

async function medirMysql() {
  const t0 = Date.now();
  try {
    await pool.query("SELECT 1");
    const mysql_ms = Date.now() - t0;
    const [[q]] = await pool.query("SHOW GLOBAL STATUS LIKE 'Questions'");
    const valor = Number(q?.Value ?? 0), ahora = Date.now();
    const consultas_s = preguntasPrevias ? Math.round(((valor - preguntasPrevias.valor) / ((ahora - preguntasPrevias.ms) / 1000)) * 10) / 10 : null;
    preguntasPrevias = { valor, ms: ahora };
    return { mysql_ms, consultas_s };
  } catch {
    return { mysql_ms: null, consultas_s: null };
  }
}

/** Toma una muestra y la guarda. contarEnLinea viene del monitor (personas con socket). */
export async function tomarMuestra(contarEnLinea = () => 0) {
  const cpu = leerCpu();
  const mem = process.memoryUsage();
  const total = os.totalmem();
  const minuto = tomarMinuto();
  const loop_ms = Math.round(loop.percentile(99) / 1e6);
  loop.reset();
  const muestra = {
    t: new Date().toISOString(),
    cpu_pct: cpu.total_pct,
    ram_pct: Math.round(((total - os.freemem()) / total) * 100),
    heap_mb: Math.round(mem.heapUsed / 1048576),
    rss_mb: Math.round(mem.rss / 1048576),
    loop_ms,
    ...minuto,
    en_linea: contarEnLinea(),
    ...(await medirMysql()),
  };
  historial.agregar(muestra);
  return muestra;
}

/** Arranca el muestreo; devuelve una función para detenerlo. */
export function iniciarMuestreo(contarEnLinea, intervaloMs = 60000) {
  loop.enable();
  leerCpu();
  const id = setInterval(() => { tomarMuestra(contarEnLinea).catch(() => {}); }, intervaloMs);
  id.unref();
  return () => { clearInterval(id); loop.disable(); };
}

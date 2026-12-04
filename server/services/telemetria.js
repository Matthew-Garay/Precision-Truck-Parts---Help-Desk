/**
 * telemetria.js — Contadores y registro de eventos del servidor para el monitor.
 *
 * Solo guarda estado en memoria del proceso (se reinicia con el servidor):
 *   - Peticiones HTTP desde el arranque: total, 4xx, 5xx y tiempo promedio.
 *   - Correos enviados y fallidos del día (se reinician a medianoche).
 *   - Buffer circular de los últimos 50 eventos relevantes:
 *     nivel (INFO | WARN | ERROR), módulo (DB, SMTP, ZOHO, SOCKET, API, SYSTEM) y mensaje.
 *
 * También reúne datos del equipo y de la carpeta storage/ para el monitor.
 *
 * @module server/services/telemetria
 */
import fs from "fs";
import os from "os";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const STORAGE = path.resolve(__dirname, "../../storage");
const MAX_EVENTOS = 50;
const MAX_ARCHIVOS_CONTADOS = 20000;
const CACHE_STORAGE_MS = 60 * 1000;

const peticiones = { total: 0, errores4xx: 0, errores5xx: 0, sumaMs: 0, ultimaMs: null };
const correo = { dia: hoyLocal(), enviados: 0, fallidos: 0 };
const alertasDia = { dia: hoyLocal(), errores: 0, advertencias: 0 };
const eventos = [];
let cacheStorage = { hasta: 0, valor: null };

function hoyLocal() {
  return new Date().toLocaleDateString("en-CA");
}

function revisarDiaCorreo() {
  if (correo.dia !== hoyLocal()) {
    correo.dia = hoyLocal();
    correo.enviados = 0;
    correo.fallidos = 0;
  }
}

function revisarDiaAlertas() {
  if (alertasDia.dia !== hoyLocal()) {
    alertasDia.dia = hoyLocal();
    alertasDia.errores = 0;
    alertasDia.advertencias = 0;
  }
}

/** Registra una petición HTTP terminada. Lo llama el middleware de server.js. */
export function registrarPeticion(status, ms) {
  peticiones.total += 1;
  peticiones.sumaMs += ms;
  peticiones.ultimaMs = Math.round(ms);
  if (status >= 500) peticiones.errores5xx += 1;
  else if (status >= 400) peticiones.errores4xx += 1;
}

/** Registra un envío de correo (exitoso o fallido) del día. */
export function registrarCorreo(ok) {
  revisarDiaCorreo();
  if (ok) correo.enviados += 1;
  else correo.fallidos += 1;
}

/** Agrega un evento al buffer circular. nivel: INFO | WARN | ERROR. */
export function registrarEvento(nivel, modulo, mensaje) {
  eventos.push({ fecha: new Date().toISOString(), nivel, modulo, mensaje: String(mensaje).slice(0, 300) });
  if (eventos.length > MAX_EVENTOS) eventos.splice(0, eventos.length - MAX_EVENTOS);
  revisarDiaAlertas();
  if (nivel === "ERROR") alertasDia.errores += 1;
  else if (nivel === "WARN") alertasDia.advertencias += 1;
}

/** Errores y advertencias registrados hoy (no se limitan al buffer de 50). */
export function metricasAlertasHoy() {
  revisarDiaAlertas();
  return { errores: alertasDia.errores, advertencias: alertasDia.advertencias };
}

/** Eventos recientes, del más nuevo al más viejo. */
export function eventosRecientes() {
  return [...eventos].reverse();
}

/** Peticiones y tiempos desde el arranque del proceso. */
export function metricasHttp() {
  return {
    total: peticiones.total,
    errores_4xx: peticiones.errores4xx,
    errores_5xx: peticiones.errores5xx,
    tiempo_promedio_ms: peticiones.total > 0 ? Math.round(peticiones.sumaMs / peticiones.total) : null,
    ultima_respuesta_ms: peticiones.ultimaMs,
  };
}

/** Correos enviados y fallidos hoy. */
export function metricasCorreo() {
  revisarDiaCorreo();
  return { enviados_hoy: correo.enviados, fallidos_hoy: correo.fallidos };
}

/** Memoria del proceso Node.js en MB (RSS, heap y memoria externa a V8). */
export function memoriaProceso() {
  const m = process.memoryUsage();
  const mb = (b) => Math.round((b / 1048576) * 10) / 10;
  return {
    rss_mb: mb(m.rss),
    heap_usado_mb: mb(m.heapUsed),
    heap_total_mb: mb(m.heapTotal),
    externa_mb: mb(m.external),
  };
}

/** Datos del host: sistema, CPU, zona horaria y acceso en la red local. */
export function infoHost() {
  const cpus = os.cpus();
  const carga = os.loadavg();
  return {
    hostname: os.hostname(),
    plataforma: os.platform(),
    arquitectura: os.arch(),
    sistema: `${os.type()} ${os.release()}`,
    cpu_modelo: cpus[0]?.model?.trim() || "N/D",
    cpu_mhz: cpus[0]?.speed || null,
    nucleos: cpus.length,
    // En Windows os.loadavg() siempre devuelve 0: se reporta como no disponible.
    load_average: os.platform() === "win32" ? null : carga.map(v => Math.round(v * 100) / 100),
    zona_horaria: Intl.DateTimeFormat().resolvedOptions().timeZone || "N/D",
    node: process.version,
    puerto: Number(process.env.PORT || 3001),
    url_red: `http://${ipLocal() || "localhost"}:${Number(process.env.PORT || 3001)}`,
  };
}

// Prefiere una IP privada (la de la red local); si no hay, la primera IPv4 externa.
function ipLocal() {
  const v4 = Object.values(os.networkInterfaces())
    .flat()
    .filter(d => d && d.family === "IPv4" && !d.internal)
    .map(d => d.address);
  return v4.find(ip => /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip)) || v4[0] || null;
}

/**
 * Archivos y peso de storage/ (evidencias, insumos, manuales). Se recorre en
 * segundo plano y se guarda 60 s para no leer el disco en cada consulta.
 */
export async function metricasStorage() {
  if (cacheStorage.hasta > Date.now() && cacheStorage.valor) return cacheStorage.valor;
  let escribible = false;
  try {
    await fs.promises.access(STORAGE, fs.constants.R_OK | fs.constants.W_OK);
    escribible = true;
  } catch { /* no escribible */ }

  let archivos = 0, bytes = 0, truncado = false;
  const pila = [STORAGE];
  while (pila.length && !truncado) {
    const dir = pila.pop();
    let entradas = [];
    try { entradas = await fs.promises.readdir(dir, { withFileTypes: true }); } catch { continue; }
    for (const e of entradas) {
      const ruta = path.join(dir, e.name);
      if (e.isDirectory()) { pila.push(ruta); continue; }
      if (!e.isFile()) continue;
      try { bytes += (await fs.promises.stat(ruta)).size; } catch { continue; }
      archivos += 1;
      if (archivos >= MAX_ARCHIVOS_CONTADOS) { truncado = true; break; }
    }
  }
  const valor = {
    escribible,
    archivos,
    peso_mb: Math.round((bytes / 1048576) * 10) / 10,
    truncado,
  };
  cacheStorage = { hasta: Date.now() + CACHE_STORAGE_MS, valor };
  return valor;
}

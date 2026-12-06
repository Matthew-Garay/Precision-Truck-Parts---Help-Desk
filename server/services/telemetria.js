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

// ── Monitor del servidor: rutas, minuto, seguridad y actividad (todo con tope) ──
const MAX_RUTAS = 200, MAX_DURACIONES = 200, MAX_FALLIDOS = 50, MAX_IPS = 5000, MAX_ACTIVIDAD = 5000;
let rutas = new Map();          // "GET /api/x/:id" -> { llamadas, errores, duraciones[] }
let minuto = nuevoMinuto();
let dia = nuevoDia();
let fallidos = new Map();       // "ip|correo" -> { ip, correo, intentos, hora, tiempos[] }
let actividad = new Map();      // id_empleado -> { ts, ip }

function nuevoMinuto() { return { peticiones: 0, errores: 0, errores5xx: 0, duraciones: [] }; }
function nuevoDia() { return { dia: hoyLocal(), peticiones: 0, bloqueos429: 0, ips: new Set(), fallidos: 0, pico: { valor: 0, hora: null } }; }
function revisarDia() { if (dia.dia !== hoyLocal()) dia = nuevoDia(); }

/** Solo para pruebas: deja la telemetría del monitor como recién arrancada. */
export function _reiniciarTelemetria() {
  rutas = new Map(); minuto = nuevoMinuto(); dia = nuevoDia(); fallidos = new Map(); actividad = new Map();
}

/** Percentil p (0–100) de una lista de números; null si está vacía. */
export function percentil(valores, p) {
  if (!valores.length) return null;
  const orden = [...valores].sort((a, b) => a - b);
  return orden[Math.max(0, Math.ceil((p / 100) * orden.length) - 1)];
}

/** Registra una petición HTTP terminada. Lo llama el middleware de server.js. */
export function registrarPeticion(status, ms, { ruta, ip } = {}) {
  peticiones.total += 1;
  peticiones.sumaMs += ms;
  peticiones.ultimaMs = Math.round(ms);
  if (status >= 500) peticiones.errores5xx += 1;
  else if (status >= 400) peticiones.errores4xx += 1;

  const esError = status >= 400;
  minuto.peticiones += 1;
  if (esError) minuto.errores += 1;
  if (status >= 500) minuto.errores5xx += 1;
  if (minuto.duraciones.length < 5000) minuto.duraciones.push(ms);

  revisarDia();
  dia.peticiones += 1;
  if (status === 429) dia.bloqueos429 += 1;
  if (ip && dia.ips.size < MAX_IPS) dia.ips.add(ip);

  // Sin ruta de Express (404 a una dirección cualquiera) se agrupa aparte para no inflar el mapa.
  let clave = ruta || "(sin ruta)";
  if (!rutas.has(clave) && rutas.size >= MAX_RUTAS) clave = "(otras)";
  const r = rutas.get(clave) ?? { llamadas: 0, errores: 0, duraciones: [] };
  r.llamadas += 1;
  if (esError) r.errores += 1;
  r.duraciones.push(ms);
  if (r.duraciones.length > MAX_DURACIONES) r.duraciones.shift();
  rutas.set(clave, r);
}

/** Rutas de la API: "uso" (más llamadas) o "lentas" (mayor p95). */
export function metricasRutas(orden = "uso", limite = 10) {
  const lista = [...rutas].map(([ruta, r]) => ({ ruta, llamadas: r.llamadas, errores: r.errores, p95_ms: Math.round(percentil(r.duraciones, 95) ?? 0) }));
  lista.sort(orden === "lentas" ? (a, b) => b.p95_ms - a.p95_ms : (a, b) => b.llamadas - a.llamadas);
  return lista.slice(0, limite);
}

/** Lo acumulado desde la llamada anterior (la hace el muestreo cada minuto) y reinicia. */
export function tomarMinuto() {
  const m = minuto;
  minuto = nuevoMinuto();
  revisarDia();
  if (m.peticiones > dia.pico.valor) dia.pico = { valor: m.peticiones, hora: new Date().toISOString() };
  const p95 = percentil(m.duraciones, 95);
  return { peticiones: m.peticiones, errores: m.errores, errores_5xx: m.errores5xx, p95_ms: p95 == null ? null : Math.round(p95) };
}

/** Bloqueos por límite de intentos (429) e IPs distintas del día. */
export function metricasSeguridad() {
  revisarDia();
  return { bloqueos_429_hoy: dia.bloqueos429, ips_distintas_hoy: dia.ips.size };
}

/** "laura@dominio.mx" → "l•••@dominio.mx". */
export function enmascararCorreo(email) {
  const s = String(email ?? "").trim().toLowerCase();
  const i = s.indexOf("@");
  return i > 0 ? `${s[0]}•••${s.slice(i)}` : "•••";
}

/** Un inicio de sesión fallido (correo o contraseña incorrectos). */
export function registrarLoginFallido(ip, email) {
  revisarDia();
  dia.fallidos += 1;
  const correoM = enmascararCorreo(email);
  const clave = `${ip}|${correoM}`;
  const f = fallidos.get(clave) ?? { ip: String(ip ?? ""), correo: correoM, intentos: 0, hora: null, tiempos: [] };
  f.intentos += 1;
  f.hora = new Date().toISOString();
  f.tiempos.push(Date.now());
  if (f.tiempos.length > 50) f.tiempos.shift();
  fallidos.delete(clave);
  fallidos.set(clave, f);                          // el más reciente al final
  if (fallidos.size > MAX_FALLIDOS) fallidos.delete(fallidos.keys().next().value);
}

/** Fallidos del día y los más recientes (ip, correo enmascarado, hora, intentos). */
export function loginsFallidos() {
  revisarDia();
  const recientes = [...fallidos.values()].reverse().map(({ ip, correo, intentos, hora }) => ({ ip, correo, intentos, hora }));
  return { hoy: dia.fallidos, recientes };
}

/** Intentos fallidos por IP dentro de la ventana (para la alerta de 3 en 15 min). */
export function fallidosPorIp(ventanaMs = 15 * 60 * 1000, ahora = Date.now()) {
  const porIp = new Map();
  for (const f of fallidos.values()) {
    const n = f.tiempos.filter(t => ahora - t <= ventanaMs).length;
    if (n) porIp.set(f.ip, (porIp.get(f.ip) ?? 0) + n);
  }
  return porIp;
}

/** Última petición autenticada de un empleado (hora e IP). */
export function registrarActividad(id_empleado, ip) {
  if (actividad.size >= MAX_ACTIVIDAD && !actividad.has(id_empleado)) actividad.clear(); // tope de memoria
  actividad.set(Number(id_empleado), { ts: Date.now(), ip: String(ip ?? "") });
}
export function actividadDe(id_empleado) {
  return actividad.get(Number(id_empleado)) ?? null;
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
    peticiones_hoy: (revisarDia(), dia.peticiones),
    pico_min: dia.pico,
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

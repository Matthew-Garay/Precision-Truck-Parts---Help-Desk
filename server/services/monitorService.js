/**
  * monitorService.js — Telemetría completa del sistema para el Monitor HelpDesk.
 *
 * Reúne en una sola consulta (solo administradores):
 *   - servicios:  base de datos, Zoho, correo, tiempo real y almacenamiento,
 *                 cada uno con estado, latencia (ms) y detalle.
 *   - recursos:   CPU (% real entre muestras), RAM del host, disco de storage/,
 *                 red, uptime del equipo y sistema operativo.
 *   - servidor:   proceso Node (RSS, heap), versión, entorno y uptime.
 *   - host:       hostname, plataforma, CPU, zona horaria y URL de red local.
 *   - http:       peticiones desde el arranque, errores 4xx/5xx y tiempo promedio.
 *   - correo:     envíos y fallos del día.
 *   - db:         conexiones activas del pool, tamaño de la base y número de tablas.
 *   - sockets:    clientes conectados por rol y salas activas.
 *   - storage:    archivos y peso de storage/ (evidencias, insumos, manuales).
 *   - operacion:  KPIs de tickets, SLA de 7 y 30 días, carga por técnico, solicitudes
 *                 de insumos, desglose por sucursal y departamento, incidencias abiertas.
 *   - eventos:    últimos 50 eventos del servidor (INFO, WARN, ERROR) con su módulo.
 *   - conectados: sesiones abiertas en las últimas 12 horas.
 *
 * Si una sección falla, responde { error } y el resto sigue disponible.
 *
 * @module server/services/monitorService
 */
import fs from "fs";
import os from "os";
import path from "path";
import { fileURLToPath } from "url";
import pool from "../config/db.js";
import { smtpConfigurado, verificarSmtp } from "../config/mailer.js";
import { getIO } from "../config/socket-instance.js";
import { cpuActual, leerCpu, ultimaMuestra, serie } from "./historial.js";
import { calcularAlertas, estadoGeneral } from "./monitor-alertas.js";
import {
  registrarEvento, eventosRecientes, metricasHttp, metricasCorreo, metricasAlertasHoy,
  memoriaProceso, infoHost, metricasStorage, actividadDe,
  fallidosPorIp, loginsFallidos, metricasSeguridad, metricasRutas,
} from "./telemetria.js";
import { agruparSockets } from "../utils/agente.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const STORAGE = path.resolve(__dirname, "../../storage");
const TIMEOUT_MS = 5000;
const CACHE_SMTP_MS = 60 * 1000;
const CACHE_OPERACION_MS = 20 * 1000;
const SLA_MIN = 2880;

const conTimeout = (promesa) =>
  Promise.race([
    promesa,
    new Promise((_, rej) => setTimeout(() => rej(new Error("sin respuesta en 5 s")), TIMEOUT_MS)),
  ]);

// Último estado de cada servicio: solo se registra un evento cuando cambia.
const ultimoEstado = new Map();
const MODULO = { base_datos: "DB", zoho: "ZOHO", correo: "SMTP", tiempo_real: "SOCKET", almacenamiento: "SYSTEM" };

/** Ejecuta un chequeo y mide su duración. Nunca lanza. */
async function medir(clave, nombre, fn) {
  const t0 = Date.now();
  let resultado;
  try {
    const r = await conTimeout(fn());
    // r.ms: latencia de la última verificación real (los chequeos en caché la conservan).
    resultado = { clave, nombre, estado: r?.estado ?? "ok", ms: r?.ms ?? Date.now() - t0, detalle: r?.detalle ?? "" };
  } catch (err) {
    resultado = { clave, nombre, estado: "error", ms: Date.now() - t0, detalle: err.message || "error" };
  }
  const previo = ultimoEstado.get(clave);
  if (previo !== undefined && previo !== resultado.estado) {
    const nivel = resultado.estado === "error" ? "ERROR" : resultado.estado === "ok" ? "INFO" : "WARN";
    registrarEvento(nivel, MODULO[clave] || "SYSTEM", `${nombre}: ${previo} → ${resultado.estado}. ${resultado.detalle}`);
  }
  ultimoEstado.set(clave, resultado.estado);
  return resultado;
}

// ── Servicios ───────────────────────────────────────────────────

/** Pool de MySQL: conexiones activas (todas menos las libres) y límite. */
function infoPool() {
  const p = pool.pool;
  const todas = p?._allConnections?.length ?? null;
  const libres = p?._freeConnections?.length ?? null;
  const limite = p?.config?.connectionLimit ?? null;
  return {
    abiertas: todas,
    activas: todas != null && libres != null ? todas - libres : null,
    libres,
    limite,
  };
}

async function chequearBaseDatos() {
  await pool.query("SELECT 1");
  const p = infoPool();
  const detalle = p.activas != null && p.limite != null
    ? `${p.activas} de ${p.limite} conexiones activas`
    : "consulta SELECT 1 correcta";
  return { detalle };
}

async function chequearZoho() {
  if (!process.env.ZOHO_CLIENT_ID || !process.env.ZOHO_CLIENT_SECRET)
    return { estado: "desactivado", detalle: "Login con Zoho no configurado" };
  const base = (process.env.ZOHO_ACCOUNTS_URL || "https://accounts.zoho.com").replace(/\/+$/, "");
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${base}/.well-known/openid-configuration`, { signal: ctrl.signal });
    if (!res.ok) return { estado: "error", detalle: `Zoho respondió HTTP ${res.status}` };
    return { detalle: `${new URL(base).host} responde · credenciales configuradas` };
  } finally {
    clearTimeout(timer);
  }
}

let cacheSmtp = { hasta: 0, valor: null };
async function chequearCorreo() {
  if (!smtpConfigurado()) return { estado: "desactivado", detalle: "SMTP sin configurar" };
  if (cacheSmtp.hasta > Date.now()) return cacheSmtp.valor;
  const t0 = Date.now();
  await verificarSmtp();
  cacheSmtp = {
    hasta: Date.now() + CACHE_SMTP_MS,
    valor: { detalle: `${process.env.SMTP_HOST} acepta la cuenta (se revisa cada 60 s)`, ms: Date.now() - t0 },
  };
  return cacheSmtp.valor;
}

async function chequearTiempoReal() {
  try {
    const io = getIO();
    return { detalle: `${io.engine?.clientsCount ?? 0} clientes conectados` };
  } catch {
    return { estado: "error", detalle: "Socket.IO no inicializado" };
  }
}

async function chequearAlmacenamiento() {
  await fs.promises.access(STORAGE, fs.constants.R_OK | fs.constants.W_OK);
  return { detalle: "storage/ escribible" };
}

// ── Sockets ─────────────────────────────────────────────────────

/** Clientes Socket.IO por rol y salas activas (salas de empleado y "admins"). */
function infoSockets() {
  try {
    const io = getIO();
    let admins = 0, usuarios = 0;
    for (const s of io.sockets.sockets.values()) {
      if (s.data?.usuario?.id_rol === 1) admins += 1;
      else usuarios += 1;
    }
    const salas = [...io.sockets.adapter.rooms.keys()].filter(k => !io.sockets.sockets.has(k));
    return {
      clientes: io.engine?.clientsCount ?? admins + usuarios,
      administradores: admins,
      usuarios,
      salas_activas: salas.length,
      sala_admins: io.sockets.adapter.rooms.get("admins")?.size ?? 0,
    };
  } catch {
    return { error: "Socket.IO no inicializado" };
  }
}

// ── Base de datos ───────────────────────────────────────────────

async function infoBaseDatos() {
  const [[tam]] = await pool.query(
    `SELECT ROUND(SUM(data_length + index_length) / 1048576, 1) AS mb, COUNT(*) AS tablas
       FROM information_schema.TABLES WHERE table_schema = DATABASE()`
  );
  return { ...infoPool(), tamano_mb: Number(tam.mb ?? 0), tablas: Number(tam.tablas ?? 0) };
}

let cacheMysql = { hasta: 0, valor: null };

/** MySQL a fondo: versión, tiempo encendido, hilos, límites, consultas lentas y tablas más pesadas (caché 60 s). */
export async function infoMysql() {
  if (cacheMysql.hasta > Date.now() && cacheMysql.valor) return cacheMysql.valor;
  const base = await infoBaseDatos();
  const [[v]] = await pool.query("SELECT VERSION() AS version");
  const [estado] = await pool.query(
    "SHOW GLOBAL STATUS WHERE Variable_name IN ('Uptime','Threads_connected','Slow_queries')");
  const [[max]] = await pool.query("SHOW VARIABLES LIKE 'max_connections'");
  const [top] = await pool.query(
    `SELECT table_name AS nombre, ROUND((data_length + index_length) / 1048576, 1) AS mb
       FROM information_schema.TABLES WHERE table_schema = DATABASE()
      ORDER BY (data_length + index_length) DESC LIMIT 5`);
  const st = Object.fromEntries(estado.map(r => [r.Variable_name, Number(r.Value)]));
  const valor = {
    ...base,
    version: v.version,
    uptime_s: st.Uptime ?? null,
    hilos: st.Threads_connected ?? null,
    consultas_lentas: st.Slow_queries ?? null,
    max_conexiones: Number(max?.Value ?? 0),
    top_tablas: top.map(t => ({ nombre: t.nombre, mb: Number(t.mb ?? 0) })),
  };
  cacheMysql = { hasta: Date.now() + 60_000, valor };
  return valor;
}

// ── Operación de HelpDesk ───────────────────────────────────────

let cacheOperacion = { hasta: 0, valor: null };

async function operacion() {
  if (cacheOperacion.hasta > Date.now() && cacheOperacion.valor) return cacheOperacion.valor;

  const [[sla30]] = await pool.query(
    `SELECT COUNT(*) AS cerrados,
            COUNT(CASE WHEN TIMESTAMPDIFF(MINUTE, t.fecha_subido, t.fecha_resuelto) <= ? THEN 1 END) AS dentro
       FROM ticket t
      WHERE t.estatus IN ('Resuelto','No Resuelto')
        AND t.fecha_resuelto >= NOW() - INTERVAL 30 DAY`, [SLA_MIN]
  );

  const [[ins]] = await pool.query(
    `SELECT COUNT(*) AS activos, COUNT(CASE WHEN stock = 0 THEN 1 END) AS sin_stock
       FROM insumo WHERE activo = 1`
  );

  const [carga] = await pool.query(
    `SELECT e.id_empleado, CONCAT(e.nombre, ' ', e.ap_paterno) AS nombre,
            COUNT(CASE WHEN t.estatus = 'En proceso' THEN 1 END) AS activos,
            COUNT(CASE WHEN t.estatus IN ('Resuelto','No Resuelto') AND DATE(t.fecha_resuelto) = CURDATE() THEN 1 END) AS resueltos_hoy
       FROM ticket t
       JOIN empleado e ON e.id_empleado = t.id_tecnico
      GROUP BY e.id_empleado, e.nombre, e.ap_paterno
     HAVING activos > 0 OR resueltos_hoy > 0
      ORDER BY activos DESC, resueltos_hoy DESC`
  );
  const cargaMax = Math.max(1, ...carga.map(c => Number(c.activos)));

  const [porSucursal] = await pool.query(
    `SELECT nombre, COUNT(*) AS total FROM (
       SELECT COALESCE(s.nombre_sucursal, 'Sin sucursal') AS nombre
         FROM ticket t
         JOIN empleado e ON e.id_empleado = t.id_empleado
         LEFT JOIN sucursal s ON s.id_sucursal = e.id_sucursal
        WHERE t.estatus = 'En proceso'
     ) x GROUP BY nombre ORDER BY total DESC LIMIT 12`
  );
  const [porDepto] = await pool.query(
    `SELECT nombre, COUNT(*) AS total FROM (
       SELECT COALESCE(d.nombre_departamento, 'Sin departamento') AS nombre
         FROM ticket t
         JOIN empleado e ON e.id_empleado = t.id_empleado
         LEFT JOIN departamento d ON d.id_departamento = e.id_departamento
        WHERE t.estatus = 'En proceso'
     ) x GROUP BY nombre ORDER BY total DESC LIMIT 12`
  );

  const [incidencias] = await pool.query(
    `SELECT t.id_ticket, t.folio_ticket, t.titulo, t.prioridad, t.fecha_subido,
            CONCAT(e.nombre, ' ', e.ap_paterno) AS solicitante,
            CASE WHEN tn.id_empleado IS NULL THEN NULL
                 ELSE CONCAT(tn.nombre, ' ', tn.ap_paterno) END AS tecnico,
            TIMESTAMPDIFF(MINUTE, t.fecha_subido, NOW()) AS minutos_abierto
       FROM ticket t
       JOIN empleado e ON e.id_empleado = t.id_empleado
       LEFT JOIN empleado tn ON tn.id_empleado = t.id_tecnico
      WHERE t.estatus = 'En proceso'
      ORDER BY FIELD(t.prioridad, 'Urgente','Alta','Media','Baja'), t.fecha_subido
      LIMIT 30`
  );

  const [[sol]] = await pool.query(
    `SELECT
       COUNT(CASE WHEN estatus = 'En proceso' THEN 1 END) AS pendientes,
       COUNT(CASE WHEN estatus = 'En proceso' AND prioridad IN ('Urgente','Alta') THEN 1 END) AS criticas,
       COUNT(CASE WHEN estatus = 'Aceptado' AND DATE(fecha_atencion) = CURDATE() THEN 1 END) AS entregadas_hoy
     FROM solicitud`
  );

  const valor = {
    sla_30d: {
      cerrados: Number(sla30.cerrados),
      dentro: Number(sla30.dentro),
      porcentaje: sla30.cerrados > 0 ? Math.round((sla30.dentro / sla30.cerrados) * 100) : null,
    },
    carga_tecnicos: carga.map(c => ({
      id_tecnico: c.id_empleado,
      nombre: c.nombre,
      activos: Number(c.activos),
      resueltos_hoy: Number(c.resueltos_hoy),
      porcentaje_carga: Math.round((Number(c.activos) / cargaMax) * 100),
    })),
    solicitudes: {
      pendientes: Number(sol.pendientes),
      criticas: Number(sol.criticas),
      entregadas_hoy: Number(sol.entregadas_hoy),
    },
    insumos: {
      activos: Number(ins.activos),
      sin_stock: Number(ins.sin_stock),
    },
    por_sucursal: porSucursal.map(r => ({ nombre: r.nombre, total: Number(r.total) })),
    por_departamento: porDepto.map(r => ({ nombre: r.nombre, total: Number(r.total) })),
    incidencias_abiertas: incidencias.map(r => ({ ...r, minutos_abierto: Number(r.minutos_abierto) })),
  };
  cacheOperacion = { hasta: Date.now() + CACHE_OPERACION_MS, valor };
  return valor;
}

// ── Recursos del equipo ─────────────────────────────────────────

// Raíz del proyecto (donde vive server/ y client/): su disco puede ser distinto al de storage/.
const PROYECTO = path.resolve(__dirname, "../..");

async function discoInfo(ruta = STORAGE) {
  const st = await fs.promises.statfs(ruta);
  const total = Number(st.blocks) * Number(st.bsize);
  const libre = Number(st.bavail) * Number(st.bsize);
  return {
    total_gb: Math.round(total / 1e9),
    libre_gb: Math.round(libre / 1e9),
    usado_pct: total > 0 ? Math.round((1 - libre / total) * 100) : null,
  };
}

/** Raíz de la unidad de una ruta (C:\ en Windows, / en otros). */
const raizDe = (ruta) => path.parse(path.resolve(ruta)).root;

/** Unidad del sistema y unidad de los datos del HelpDesk, sin repetir la misma. */
export async function discos() {
  const sistema = os.platform() === "win32" ? raizDe(process.env.SystemDrive ? `${process.env.SystemDrive}/` : "C:/") : "/";
  const datos = raizDe(STORAGE);
  const lista = [];
  for (const [ruta, es_datos] of [[datos, true], [sistema, false]]) {
    if (lista.some(d => d.ruta.toLowerCase() === ruta.toLowerCase())) continue;
    const info = await discoInfo(ruta).catch(() => null);
    if (info) lista.push({ etiqueta: ruta.replace(/[\\/]$/, "") || "/", ruta, es_datos, ...info });
  }
  return lista;
}

/** Tamaño y número de archivos de una carpeta (recorrido con tope). */
async function medirCarpeta(dir, tope = 20000) {
  let archivos = 0, bytes = 0;
  const pila = [dir];
  while (pila.length && archivos < tope) {
    let entradas = [];
    try { entradas = await fs.promises.readdir(pila.pop(), { withFileTypes: true }); } catch { continue; }
    for (const e of entradas) {
      const ruta = path.join(e.parentPath ?? e.path, e.name);
      if (e.isDirectory()) { pila.push(ruta); continue; }
      try { bytes += (await fs.promises.stat(ruta)).size; archivos += 1; } catch { /* archivo en uso */ }
    }
  }
  return { archivos, mb: Math.round((bytes / 1048576) * 10) / 10 };
}

let cacheDesglose = { hasta: 0, valor: null };
/** Archivos y peso por carpeta de storage/ (evidencias, manuales, insumos, perfiles…), caché 60 s. */
export async function desgloseStorage() {
  if (cacheDesglose.hasta > Date.now() && cacheDesglose.valor) return cacheDesglose.valor;
  let carpetas = [];
  try { carpetas = (await fs.promises.readdir(STORAGE, { withFileTypes: true })).filter(e => e.isDirectory() && !e.name.startsWith("_")); } catch { /* sin storage */ }
  const valor = [];
  for (const c of carpetas) valor.push({ carpeta: c.name, ...(await medirCarpeta(path.join(STORAGE, c.name))) });
  valor.sort((a, b) => b.mb - a.mb);
  cacheDesglose = { hasta: Date.now() + 60_000, valor };
  return valor;
}

/** Carpeta logs/ del proyecto: número de archivos y peso en KB. */
export async function infoLogs() {
  const { archivos, mb } = await medirCarpeta(path.join(PROYECTO, "logs"));
  return { archivos, kb: Math.round(mb * 1024) };
}

const HORAS_RESPALDO = 48;
let cachePesoRespaldo = { ruta: null, hasta: 0, mb: null };

/**
 * Último respaldo (carpeta respaldo_* más reciente): ok si tiene menos de 48 h,
 * atrasado si más, sin_respaldo si no hay. Nunca lanza.
 */
export async function evaluarRespaldo(dir, ahora = Date.now()) {
  const vacio = { estado: "sin_respaldo", fecha: null, horas: null, mb: null, mismo_disco: false, carpeta: null };
  let entradas;
  try { entradas = await fs.promises.readdir(dir, { withFileTypes: true }); } catch { return vacio; }
  const candidatos = [];
  for (const e of entradas) {
    if (!e.isDirectory() || !e.name.startsWith("respaldo_")) continue;
    const ruta = path.join(dir, e.name);
    try { candidatos.push({ ruta, nombre: e.name, ms: (await fs.promises.stat(ruta)).mtimeMs }); } catch { /* sin permiso */ }
  }
  if (!candidatos.length) return vacio;
  const ultimo = candidatos.sort((a, b) => b.ms - a.ms)[0];
  const horas = Math.floor((ahora - ultimo.ms) / 3600e3);
  if (cachePesoRespaldo.ruta !== ultimo.ruta || cachePesoRespaldo.hasta < Date.now())
    cachePesoRespaldo = { ruta: ultimo.ruta, hasta: Date.now() + 10 * 60_000, mb: (await medirCarpeta(ultimo.ruta)).mb };
  return {
    estado: horas >= HORAS_RESPALDO ? "atrasado" : "ok",
    fecha: new Date(ultimo.ms).toISOString(),
    horas,
    mb: cachePesoRespaldo.mb,
    mismo_disco: raizDe(dir).toLowerCase() === raizDe(STORAGE).toLowerCase(),
    carpeta: ultimo.nombre,
  };
}

/** Respaldo de la carpeta configurada (BACKUP_DIR) o de Backups/ en la raíz del proyecto. */
export const infoRespaldo = () => evaluarRespaldo(process.env.BACKUP_DIR || path.join(PROYECTO, "Backups"));

function redInfo() {
  return Object.entries(os.networkInterfaces())
    .map(([nombre, datos]) => {
      const v4 = (datos || []).find(d => d.family === "IPv4" && !d.internal);
      const v6 = (datos || []).find(d => d.family === "IPv6" && !d.internal);
      return { nombre, ipv4: v4?.address ?? null, ipv6: v6?.address ?? null };
    })
    .filter(i => i.ipv4 || i.ipv6);
}

async function recursosEquipo() {
  const total = os.totalmem();
  const libre = os.freemem();
  const cpus = os.cpus();
  return {
    // La CPU la lee el muestreo de historial.js; antes de la primera muestra se lee aquí una vez.
    cpu_pct: cpuActual().total_pct ?? leerCpu().total_pct,
    cpus: cpus.length,
    cpu_mhz: cpus[0]?.speed || null,
    ram: {
      total_gb: Math.round((total / 1073741824) * 10) / 10,
      usada_pct: Math.round(((total - libre) / total) * 100),
    },
    disco: await discoInfo(),
    disco_proyecto: await discoInfo(PROYECTO).catch(() => null),
    red: redInfo(),
    uptime_equipo_s: Math.floor(os.uptime()),
    sistema: `${os.type()} ${os.release()}`,
  };
}

// ── Accesos de hoy ───────────────────────────────────────────────

/** Inicios de sesión de hoy por hora (0–23) y total. */
export async function accesosHoy() {
  const [rows] = await pool.query(
    `SELECT HOUR(fecha_entrada) AS hora, COUNT(*) AS n
       FROM historial_acceso
      WHERE fecha_entrada >= CURDATE()
      GROUP BY HOUR(fecha_entrada)`);
  const por_hora = Array(24).fill(0);
  for (const r of rows) por_hora[Number(r.hora)] = Number(r.n);
  return { total: por_hora.reduce((a, b) => a + b, 0), por_hora };
}

// ── Conectados ahora (Socket.IO) ─────────────────────────────────

/** Sockets vivos; [] si Socket.IO aún no arrancó. */
function socketsVivos() {
  try { return [...getIO().sockets.sockets.values()]; } catch { return []; }
}

/** Personas distintas con al menos una pestaña conectada (para el historial). */
export const contarEnLinea = () => agruparSockets(socketsVivos()).length;

/**
 * Quién está conectado ahora: nombre, rol, departamento, sucursal, IPs, navegador
 * y sistema, pestañas, desde cuándo y última actividad. Admins primero.
 */
export async function conectadosAhora() {
  const filas = agruparSockets(socketsVivos());
  if (!filas.length) return [];
  const [rows] = await pool.query(
    `SELECT e.id_empleado, e.nombre, e.ap_paterno, e.id_rol, d.nombre_departamento, s.nombre_sucursal
       FROM empleado e
       LEFT JOIN departamento d ON d.id_departamento = e.id_departamento
       LEFT JOIN sucursal s     ON s.id_sucursal     = e.id_sucursal
      WHERE e.id_empleado IN (?)`, [filas.map(f => f.id_empleado)]);
  const datos = new Map(rows.map(r => [r.id_empleado, r]));
  return filas
    .filter(f => datos.has(f.id_empleado))
    .map(f => {
      const r = datos.get(f.id_empleado);
      const act = actividadDe(f.id_empleado);
      return {
        id_empleado: f.id_empleado,
        nombre: `${r.nombre} ${r.ap_paterno}`.trim(),
        rol: r.id_rol === 1 ? "Administrador" : "Usuario",
        departamento: r.nombre_departamento ?? null,
        sucursal: r.nombre_sucursal ?? null,
        ips: f.ips,
        agente: f.agente,
        pestanas: f.pestanas,
        desde: f.desde ? new Date(f.desde).toISOString() : null,
        ultima_actividad: act ? new Date(act.ts).toISOString() : null,
      };
    })
    .sort((a, b) => (a.rol === b.rol ? String(a.desde).localeCompare(String(b.desde)) : a.rol === "Administrador" ? -1 : 1));
}

/** Sección protegida: si falla devuelve { error } en vez de tumbar todo el monitor. */
const seccion = (promesa) => promesa.catch(err => ({ error: err.message || "No disponible" }));

/** Estado completo del sistema, en paralelo. */
export async function estadoSistema() {
  const servicios = await Promise.all([
    medir("base_datos",     "Base de datos",           chequearBaseDatos),
    medir("zoho",           "Zoho (inicio de sesión)", chequearZoho),
    medir("correo",         "Correo (SMTP)",           chequearCorreo),
    medir("tiempo_real",    "Tiempo real (Socket.IO)", chequearTiempoReal),
    medir("almacenamiento", "Almacenamiento",          chequearAlmacenamiento),
  ]);

  const [recursos, personas, mysql, operacionDatos, storage, listaDiscos, carpetas, logs, respaldo, accesos] = await Promise.all([
    seccion(recursosEquipo()),
    seccion(conectadosAhora()).then(v => (Array.isArray(v) ? v : [])),
    seccion(infoMysql()),
    seccion(operacion()),
    seccion(metricasStorage()),
    seccion(discos()).then(v => (Array.isArray(v) ? v : [])),
    seccion(desgloseStorage()).then(v => (Array.isArray(v) ? v : [])),
    seccion(infoLogs()),
    seccion(infoRespaldo()),
    seccion(accesosHoy()),
  ]);

  const host = infoHost();
  const cpu = cpuActual().total_pct == null ? leerCpu() : cpuActual();
  const ultima = ultimaMuestra();
  const fallidos_por_ip = fallidosPorIp();
  const errores_5xx_hora = serie("1h").reduce((t, m) => t + (m.errores_5xx ?? 0), 0);
  const alertas = calcularAlertas({ servicios, recursos, discos: listaDiscos, respaldo, ultima, fallidos_por_ip, errores_5xx_hora });

  return {
    generado_en: new Date().toISOString(),
    estado_general: estadoGeneral(alertas),
    alertas,
    servicios,
    recursos,
    cpu: { total_pct: cpu.total_pct, nucleos: cpu.nucleos, modelo: host.cpu_modelo, mhz: host.cpu_mhz },
    discos: listaDiscos,
    conectados: personas,
    accesos_hoy: accesos,
    fallidos: loginsFallidos(),
    seguridad: {
      ...metricasSeguridad(),
      https: String(process.env.APP_URL || "").toLowerCase().startsWith("https://"),
      url: host.url_red,
      puerto: host.puerto,
      interfaces: recursos?.red ?? [],
    },
    rutas: { uso: metricasRutas("uso", 8), lentas: metricasRutas("lentas", 8) },
    host,
    servidor: {
      uptime_s: Math.floor(process.uptime()),
      arranque: new Date(Date.now() - process.uptime() * 1000).toISOString(),
      pid: process.pid,
      memoria_mb: memoriaProceso().heap_usado_mb,
      memoria: memoriaProceso(),
      node: process.version,
      entorno: process.env.NODE_ENV || "development",
      loop_ms: ultima?.loop_ms ?? null,
    },
    http: metricasHttp(),
    correo: metricasCorreo(),
    alertas_hoy: metricasAlertasHoy(),
    mysql,
    db: mysql, // shortcut: alias para el monitor anterior; se quita al cambiar el cliente (tarea 10)
    sockets: infoSockets(),
    storage,
    archivos: { carpetas, logs },
    respaldo,
    operacion: operacionDatos,
    eventos: eventosRecientes(),
  };
}

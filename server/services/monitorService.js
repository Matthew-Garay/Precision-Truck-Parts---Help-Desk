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
import {
  registrarEvento, eventosRecientes, metricasHttp, metricasCorreo, metricasAlertasHoy,
  memoriaProceso, infoHost, metricasStorage,
} from "./telemetria.js";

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

// El uso de CPU sale de la diferencia entre dos muestras de os.cpus().
function muestraCpuActual() {
  const cpus = os.cpus();
  return {
    idle:  cpus.reduce((a, c) => a + c.times.idle, 0),
    total: cpus.reduce((a, c) => a + c.times.user + c.times.nice + c.times.sys + c.times.idle + c.times.irq, 0),
  };
}
let muestraCpu = muestraCpuActual();

function usoCpuPct() {
  const ahora = muestraCpuActual();
  const dTotal = ahora.total - muestraCpu.total;
  const dIdle  = ahora.idle - muestraCpu.idle;
  muestraCpu = ahora;
  if (dTotal <= 0) return null;
  return Math.round((1 - dIdle / dTotal) * 100);
}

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
    cpu_pct: usoCpuPct(),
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

/** Personas con sesión abierta en las últimas 12 horas (sesiones del historial de acceso). */
async function conectados() {
  const [rows] = await pool.query(
    `SELECT h.id_acceso, h.fecha_entrada, e.nombre, e.ap_paterno, e.id_rol
       FROM historial_acceso h
       JOIN empleado e ON e.id_empleado = h.id_empleado
      WHERE h.fecha_salida IS NULL
        AND h.fecha_entrada > NOW() - INTERVAL 12 HOUR
        AND e.eliminado = 0
      ORDER BY h.fecha_entrada DESC
      LIMIT 100`
  );
  return rows.map(r => ({
    nombre: `${r.nombre} ${r.ap_paterno}`.trim(),
    rol: r.id_rol === 1 ? "Administrador" : "Usuario",
    desde: r.fecha_entrada,
  }));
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

  const [recursos, personas, db, operacionDatos, storage] = await Promise.all([
    seccion(recursosEquipo()),
    seccion(conectados()).then(v => (Array.isArray(v) ? v : [])),
    seccion(infoBaseDatos()),
    seccion(operacion()),
    seccion(metricasStorage()),
  ]);

  return {
    generado_en: new Date().toISOString(),
    servicios,
    recursos,
    conectados: personas,
    host: infoHost(),
    servidor: {
      uptime_s: Math.floor(process.uptime()),
      memoria_mb: memoriaProceso().heap_usado_mb,
      memoria: memoriaProceso(),
      node: process.version,
      entorno: process.env.NODE_ENV || "development",
    },
    http: metricasHttp(),
    correo: metricasCorreo(),
    alertas_hoy: metricasAlertasHoy(),
    db,
    sockets: infoSockets(),
    storage,
    operacion: operacionDatos,
    eventos: eventosRecientes(),
  };
}

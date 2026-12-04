/**
 * estado-sistema.js — Estado de las conexiones del sistema para el monitor.
 *
 * Cada chequeo responde { clave, nombre, estado, ms, detalle }:
 *   estado: "ok" | "error" | "desactivado"
 *
 *   - base_datos: consulta SELECT 1 y ocupación del pool.
 *   - zoho:       documento de descubrimiento OIDC de Zoho (sin credenciales).
 *   - correo:     verificación SMTP (cacheada 60 s para no abrir conexiones
 *                 cada 30 s).
 *   - tiempo_real: clientes Socket.IO conectados.
 *   - almacenamiento: la carpeta storage/ es escribible.
 *
 * Ningún chequeo puede tardar más de TIMEOUT_MS: un servicio caído no bloquea el monitor.
 *
 * @module server/services/estado-sistema
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import pool from "../config/db.js";
import { smtpConfigurado, verificarSmtp } from "../config/mailer.js";
import { getIO } from "../config/socket-instance.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const STORAGE = path.resolve(__dirname, "../../storage");
const TIMEOUT_MS = 5000;
const CACHE_SMTP_MS = 60 * 1000;

const conTimeout = (promesa) =>
  Promise.race([
    promesa,
    new Promise((_, rej) => setTimeout(() => rej(new Error("sin respuesta en 5 s")), TIMEOUT_MS)),
  ]);

/** Ejecuta un chequeo y mide su duración. Nunca lanza. */
async function medir(clave, nombre, fn) {
  const t0 = Date.now();
  try {
    const r = await conTimeout(fn());
    return { clave, nombre, estado: r?.estado ?? "ok", ms: Date.now() - t0, detalle: r?.detalle ?? "" };
  } catch (err) {
    return { clave, nombre, estado: "error", ms: Date.now() - t0, detalle: err.message || "error" };
  }
}

async function chequearBaseDatos() {
  await pool.query("SELECT 1");
  return { detalle: "consulta SELECT 1 correcta" };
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
  await verificarSmtp();
  cacheSmtp = { hasta: Date.now() + CACHE_SMTP_MS, valor: { detalle: `${process.env.SMTP_HOST} acepta la cuenta` } };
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
  await fs.promises.access(STORAGE, fs.constants.W_OK);
  return { detalle: "storage/ escribible" };
}

/** Estado de todas las conexiones, en paralelo. */
export async function estadoSistema() {
  const servicios = await Promise.all([
    medir("base_datos",     "Base de datos",       chequearBaseDatos),
    medir("zoho",           "Zoho (inicio de sesión)", chequearZoho),
    medir("correo",         "Correo (SMTP)",        chequearCorreo),
    medir("tiempo_real",    "Tiempo real (Socket.IO)", chequearTiempoReal),
    medir("almacenamiento", "Almacenamiento",       chequearAlmacenamiento),
  ]);
  const mem = process.memoryUsage();
  return {
    generado_en: new Date().toISOString(),
    servicios,
    servidor: {
      uptime_s:   Math.floor(process.uptime()),
      memoria_mb: Math.round(mem.heapUsed / 1024 / 1024),
      node:       process.version,
      entorno:    process.env.NODE_ENV || "development",
    },
  };
}

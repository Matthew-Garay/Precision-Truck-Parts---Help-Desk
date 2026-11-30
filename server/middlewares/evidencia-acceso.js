/**
 * evidencia-acceso.js — Fotos de tickets: solo las ve quien tiene derecho.
 *
 * Antes /storage era público: cualquiera con la URL veía las fotos del ticket
 * (los folios y los nombres de archivo son predecibles). Ahora:
 *   1. Hace falta sesión. Las etiquetas <img> no envían cabeceras, así que el
 *      token puede ir en el parámetro ?t= (lo acepta solo esta ruta).
 *   2. Solo el dueño del ticket o un administrador (técnico) puede verla.
 *
 * @module server/middlewares/evidencia-acceso
 */
import pool from "../config/db.js";
import { requireAuth } from "./auth-middleware.js";
import { safeResolvePath } from "./security.js";
import { EVIDENCIAS_BASE } from "./upload-evidencias.js";

/** Pasa ?t=<token> a la cabecera Authorization, solo para esta ruta. */
export function tokenEnUrl(req, _res, next) {
  if (!req.headers.authorization && typeof req.query.t === "string" && req.query.t) {
    req.headers.authorization = `Bearer ${req.query.t}`;
  }
  next();
}

/** req.params[0] es el folio del ticket. */
export async function puedeVerEvidencia(req, res, next) {
  const folio = String(req.params[0] ?? "");
  const [[ticket]] = await pool.query(
    "SELECT id_empleado FROM ticket WHERE folio_ticket = ? LIMIT 1", [folio]);
  if (!ticket) return res.status(404).json({ error: "No encontrado" });
  if (req.usuario.id_rol !== 1 && ticket.id_empleado !== req.usuario.id_empleado)
    return res.status(403).json({ error: "Acceso no autorizado" });
  next();
}

/** Sirve un archivo de evidencia: req.params[0] = folio, req.params[1] = nombre. */
export function servirEvidencia(req, res) {
  let ruta;
  try {
    ruta = safeResolvePath(EVIDENCIAS_BASE, String(req.params[0]), String(req.params[1]));
  } catch {
    return res.status(400).json({ error: "Ruta no válida" });
  }
  res.set("Cache-Control", "private, max-age=3600");
  res.set("X-Content-Type-Options", "nosniff");
  res.sendFile(ruta, (err) => {
    if (err && !res.headersSent) res.status(404).json({ error: "Archivo no encontrado" });
  });
}

/** Ruta: GET /storage/Evidencias_Tickets/<folio>/<resto> (también miniaturas en min/). */
export const RUTA_EVIDENCIAS = /^\/storage\/Evidencias_Tickets\/([^/]+)\/(.+)$/;
export const verEvidencia = [tokenEnUrl, requireAuth, puedeVerEvidencia, servirEvidencia];

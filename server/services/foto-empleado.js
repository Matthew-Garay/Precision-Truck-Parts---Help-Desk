/**
 * foto-empleado.js — Foto de perfil del empleado, tomada de Zoho.
 *
 * Al iniciar sesión con Zoho, el id_token trae el claim `picture`. Se descarga
 * solo si la URL apunta a un dominio de Zoho, se normaliza con sharp (cuadrada,
 * sin recortar, hasta 1024 px sin ampliar, JPEG, sin metadatos) y se guarda en
 * storage/Perfiles/<id>.jpg. La resolución final nunca supera la de Zoho.
 *
 * La carpeta NO se sirve por el estático público de /storage: la foto solo
 * sale por GET /api/empleados/:id/foto (con sesión).
 *
 * Si algo falla (red, tipo de archivo, tamaño), el login no se interrumpe:
 * se conserva la foto anterior o no hay foto.
 *
 * @module server/services/foto-empleado
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import sharp from "sharp";
import pool from "../config/db.js";
import { cache } from "../config/cache.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const CARPETA_FOTOS = path.resolve(__dirname, "../../storage/Perfiles");

// Lado máximo de salida. Nunca se amplía: si Zoho entrega 256 px, la foto queda en 256 px.
const LADO_MAX = 1024;
// Límite de píxeles de entrada: una imagen enorme puede agotar la memoria del
// proceso (sharp es nativo y su fallo tumba el servidor entero, no es un error
// que se pueda atrapar). 25 Mpx cubre cualquier foto de perfil razonable.
const MAX_PIXELES = 25_000_000;
const TIPOS_OK = /^image\/(jpeg|png|webp|gif)$/i;
const MAX_BYTES = 3 * 1024 * 1024;   // 3 MB de descarga como máximo
const TIMEOUT_MS = 8000;

// Hosts de Zoho permitidos. Evita que el id_token nos haga descargar de
// cualquier URL (y que mandemos el token de acceso a terceros).
const HOST_ZOHO = /(^|\.)zoho(cdn|static)?\.(com|eu|in|com\.au|jp|ca)$/i;

export const esUrlZoho = (url) => {
  try {
    const u = new URL(String(url));
    return u.protocol === "https:" && HOST_ZOHO.test(u.hostname);
  } catch {
    return false;
  }
};

const rutaFoto = (id_empleado) => path.join(CARPETA_FOTOS, `${Number(id_empleado)}.jpg`);

/** URL de la foto para el cliente (cambia con `v` cuando se resincroniza). */
export const urlFoto = (id_empleado, fecha) =>
  fecha ? `/api/empleados/${Number(id_empleado)}/foto?v=${new Date(fecha).getTime()}` : null;

/** Ruta absoluta de la foto si existe, o null. */
export const rutaFotoExistente = (id_empleado) => {
  const p = rutaFoto(id_empleado);
  return fs.existsSync(p) ? p : null;
};

/** Borra la foto del empleado del disco (si existe). Nunca lanza error. */
export const borrarFotoEmpleado = async (id_empleado) => {
  try {
    await fs.promises.rm(rutaFoto(id_empleado), { force: true });
  } catch { /* sin foto o sin permiso: no es motivo para fallar el borrado */ }
};

/**
 * Descarga la imagen de `url` (con el token de Zoho si hace falta) y la guarda.
 * Devuelve la fecha de sincronización o null si no se pudo.
 */
export const sincronizarFotoZoho = async ({ id_empleado, url, accessToken }) => {
  if (!esUrlZoho(url)) return null;

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const cabeceras = accessToken ? { Authorization: `Zoho-oauthtoken ${accessToken}` } : {};
    const res = await fetch(url, { headers: cabeceras, signal: ctrl.signal, redirect: "error" });
    if (!res.ok) return null;
    const tipo = res.headers.get("content-type") || "";
    const len = Number(res.headers.get("content-length") || 0);
    console.info(`[foto Zoho] id ${id_empleado}: ${tipo || "sin tipo"} · ${len} bytes`);
    // Zoho manda "image/png;charset=UTF-8": se compara solo el tipo, sin parámetros.
    if (!TIPOS_OK.test(tipo.split(";")[0].trim())) return null;
    if (len > MAX_BYTES) return null;

    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length === 0 || buf.length > MAX_BYTES) return null;

    // Fondo blanco (las PNG transparentes no se ven negras) y la imagen completa:
    // "contain" encaja la foto entera dentro de un cuadrado, sin recortar.
    const BLANCO = { r: 255, g: 255, b: 255, alpha: 1 };
    const original = await sharp(buf, { limitInputPixels: MAX_PIXELES }).metadata();
    console.info(`[foto Zoho] id ${id_empleado}: origen ${original.width}x${original.height} px`);
    // Lado = el mayor del original, sin pasar de LADO_MAX: nunca se estira la imagen.
    const lado = Math.min(Math.max(original.width || 0, original.height || 0), LADO_MAX);
    if (lado < 1) return null;
    const jpg = await sharp(buf, { limitInputPixels: MAX_PIXELES })
      .rotate()
      .flatten({ background: BLANCO })
      .resize({ width: lado, height: lado, fit: "contain", background: BLANCO })
      .jpeg({ quality: 95, chromaSubsampling: "4:4:4", mozjpeg: true })
      .toBuffer();

    fs.mkdirSync(CARPETA_FOTOS, { recursive: true });
    fs.writeFileSync(rutaFoto(id_empleado), jpg);

    await pool.query("UPDATE empleado SET foto_actualizada = NOW() WHERE id_empleado = ?", [Number(id_empleado)]);
    // La lista de empleados va en caché: sin esto la foto tarda en aparecer.
    cache.delMany(["empleados:all", `empleado:nombre:${Number(id_empleado)}`]);
    return new Date();
  } catch (err) {
    console.warn("[foto Zoho] no se sincronizó:", err.message);
    return null;
  } finally {
    clearTimeout(timer);
  }
};

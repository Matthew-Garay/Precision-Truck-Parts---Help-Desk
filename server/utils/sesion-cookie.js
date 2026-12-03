/**
 * sesion-cookie.js — Cookie httpOnly que guarda el JWT de la sesión.
 *
 * El navegador NO guarda el token en localStorage (antes sí, y cualquier script
 * de la página podía leerlo). Ahora el servidor lo entrega en una cookie:
 *   - httpOnly: el JavaScript de la página no puede leerla.
 *   - sameSite lax: no viaja en peticiones iniciadas desde otros sitios (CSRF);
 *     además las rutas de escritura exigen la cabecera x-requested-with.
 *   - secure: solo por HTTPS (cuando APP_URL es https://).
 *
 * El JWT sigue siendo el mismo (12 h, con la versión de sesión `ver`).
 *
 * @module server/utils/sesion-cookie
 */

export const NOMBRE_COOKIE_SESION = "hd_sesion";
const DURACION_MS = 12 * 60 * 60 * 1000; // igual que expiresIn del JWT

/** true si la app se sirve por HTTPS (APP_URL). Los navegadores descartan cookies `Secure` en http. */
export const esHttps = () => String(process.env.APP_URL || "").toLowerCase().startsWith("https://");

const opciones = () => ({
  httpOnly: true,
  sameSite: "lax",
  secure:   esHttps(),
  path:     "/",
});

/** Escribe la cookie de sesión en la respuesta. */
export function emitirSesion(res, token) {
  res.cookie(NOMBRE_COOKIE_SESION, token, { ...opciones(), maxAge: DURACION_MS });
}

/** Borra la cookie de sesión (cierre de sesión). */
export function borrarSesion(res) {
  res.clearCookie(NOMBRE_COOKIE_SESION, opciones());
}

/**
 * Obtiene el JWT de la petición: primero la cabecera Authorization (scripts y
 * pruebas), y si no hay, la cookie de sesión.
 */
export function tokenDePeticion(req) {
  const header = req.headers["authorization"];
  if (header?.startsWith("Bearer ")) return header.slice(7);
  const valor = req.cookies?.[NOMBRE_COOKIE_SESION];
  return typeof valor === "string" && valor ? valor : null;
}

/**
 * Igual que tokenDePeticion pero para el handshake de Socket.io, que trae
 * las cookies en `handshake.headers.cookie` (sin cookie-parser).
 */
export function tokenDeCabeceraCookie(cookieHeader) {
  for (const parte of String(cookieHeader || "").split(";")) {
    const i = parte.indexOf("=");
    if (i < 0) continue;
    if (parte.slice(0, i).trim() === NOMBRE_COOKIE_SESION) {
      try { return decodeURIComponent(parte.slice(i + 1).trim()) || null; }
      catch { return null; }
    }
  }
  return null;
}

/**
 * mensajes.js — Textos y límites compartidos por la pantalla de inicio de sesión.
 *
 * @module client/components/Login/mensajes
 * @exports MSG_SIN_CONEXION, MAX_INTENTOS, BLOQUEO_SEG
 */

/** Mensaje único cuando no hay respuesta del servidor (antes repetido en 7 lugares). */
export const MSG_SIN_CONEXION = "No se pudo conectar con el servidor";

/** Intentos fallidos antes del bloqueo temporal en el navegador. */
export const MAX_INTENTOS = 3;

/** Duración del bloqueo temporal (segundos) cuando el cliente lo aplica. */
export const BLOQUEO_SEG = 30;

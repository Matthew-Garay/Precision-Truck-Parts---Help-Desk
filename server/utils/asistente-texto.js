/**
 * asistente-texto.js — Funciones puras del asistente de soporte: limpieza de
 * datos personales, historial de la conversación, límite por usuario y lectura
 * de la respuesta de Gemini. No usan base de datos ni red, para poder probarse solas.
 *
 * @module server/utils/asistente-texto
 */

export const MAX_TURNOS = 6;               // mensajes previos que se envían como contexto
export const MAX_CARACTERES_TURNO = 400;
export const LIMITE_POR_HORA = 20;         // consultas por usuario y hora (cuota gratuita)

const usos = new Map(); // idEmpleado -> { inicio, n }
const MARCA_FUENTES = /^\s*USA_FUENTES:\s*(s[ií]|no)\s*\n?/i;

/** Quita correos y números de 5 dígitos o más antes de salir del servidor. */
export const sanitizar = (texto) => String(texto ?? '')
  .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[correo]')
  .replace(/\b\d{5,}\b/g, '[número]')
  .trim();

/**
 * Deja solo los últimos turnos válidos, sin datos personales y con tamaño fijo.
 * Lo que envía el navegador no se confía: rol desconocido o texto vacío se descartan.
 */
export const historialSeguro = (historial) => {
  if (!Array.isArray(historial)) return [];
  return historial
    .filter(t => t && (t.rol === 'usuario' || t.rol === 'asistente') && typeof t.texto === 'string')
    .slice(-MAX_TURNOS)
    .map(t => ({
      rol: t.rol,
      texto: sanitizar(t.texto).slice(0, MAX_CARACTERES_TURNO),
    }))
    .filter(t => t.texto.length > 0);
};

/** Comprueba y cuenta el uso del usuario. Devuelve false si ya llegó al límite. */
export const dentroDeLimite = (idEmpleado, ahora = Date.now()) => {
  const u = usos.get(idEmpleado);
  if (!u || ahora - u.inicio > 60 * 60 * 1000) {
    usos.set(idEmpleado, { inicio: ahora, n: 1 });
    return true;
  }
  if (u.n >= LIMITE_POR_HORA) return false;
  u.n++;
  return true;
};

const MARCA_DESTINO = /\n?\s*DESTINO:\s*(insumo|ticket|ninguno)\s*$/i;

/**
 * Quita la última línea "DESTINO: insumo|ticket|ninguno" y la devuelve aparte.
 * insumo = piden un material (se manda a Gestión de Insumos); ticket = problema técnico (se manda a reportar).
 */
export const extraerDestino = (texto) => {
  const m = texto.match(MARCA_DESTINO);
  if (!m) return { texto: texto.trim(), destino: 'ninguno' };
  return { texto: texto.slice(0, m.index).trim(), destino: m[1].toLowerCase() };
};

/** Separa la marca USA_FUENTES de los pasos. Sin marca válida se asume que no se usaron fuentes. */
export const interpretarRespuesta = (texto) => {
  const m = texto.match(MARCA_FUENTES);
  if (!m) return { pasos: texto.trim(), usaFuentes: false };
  return {
    pasos: texto.slice(m[0].length).trim(),
    usaFuentes: /^s/i.test(m[1]),
  };
};

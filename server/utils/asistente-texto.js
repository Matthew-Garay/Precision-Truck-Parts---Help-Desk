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

// Pide que se cree un ticket: "crea/levanta/abre ... ticket|reporte" (sin tildes, en minúsculas).
const PIDE_TICKET = /\b(crea|crear|creame|levanta|levantar|levantame|abre|abrir|abreme|haz|hacer|hazme|genera|generar|registra|registrar|reporta|reportar|reportame|quiero|necesito|pon|ponme|pongan)\b[^.?!\n]{0,60}\b(ticket|tiquet|reporte)s?\b/;

/** true si la persona pide crear un ticket (no si solo pregunta cómo hacerlo). */
export const esPeticionDeTicket = (texto) => PIDE_TICKET.test(
  String(texto ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase());

// Pregunta por el estado de un ticket o solicitud propios ("¿en qué va mi ticket?").
// "sigue sin funcionar" NO entra: es seguimiento de un problema, no consulta de registros.
const PIDE_ESTADO = /\b(en que va|en que estado|estado de|mi ticket|mis tickets|mi reporte|mis reportes|mi solicitud|mis solicitudes|avance de|ya (lo )?(atendieron|revisaron|resolvieron)|cuando (me|lo) (atienden|resuelven))\b/;

/** true si la persona pregunta por el estado de sus propios tickets o solicitudes. */
export const esPreguntaDeEstado = (texto) => PIDE_ESTADO.test(
  String(texto ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase());

// Orden al inicio del mensaje ("necesito que me levanten un ticket, ...") que no forma parte del problema.
const ORDEN_TICKET = /^\s*(por favor,?\s*)?(?:(?:me|te)\s+)?(crea|crear|creame|levanta|levantar|levantame|abre|abrir|abreme|haz|hacer|hazme|genera|generar|registra|registrar|reporta|reportar|reportame|quiero|necesito|pon|ponme|pongan)\b[^:.\n]{0,60}\b(ticket|tiquet|reporte)s?\b\s*[:,-]?\s*/i;

/** Quita la orden de crear el ticket y deja el problema. Si no queda nada, devuelve el texto completo. */
export const quitarOrdenDeTicket = (texto) => {
  const original = String(texto ?? '').trim();
  const sin = original.replace(ORDEN_TICKET, '').trim();
  return sin.length >= 5 ? sin : original;
};

const PRIORIDADES = ['Urgente', 'Alta', 'Media', 'Baja'];

/** Lee la respuesta de Gemini como JSON. Devuelve null si no es JSON válido. */
export const leerJson = (texto) => {
  const s = String(texto ?? '').trim();
  try { return JSON.parse(s); } catch { /* se intenta recortar abajo */ }
  const ini = s.indexOf('{');
  const fin = s.lastIndexOf('}');
  if (ini < 0 || fin <= ini) return null;
  try { return JSON.parse(s.slice(ini, fin + 1)); } catch { return null; }
};

/**
 * Valida el borrador de ticket que devuelve Gemini. Lo dudoso se sustituye por
 * un valor seguro: prioridad Media, categoría null (la elige la persona) y el
 * texto original como descripción, para no inventar datos.
 */
export const normalizarBorrador = (raw, { categorias = [], textoOriginal = '' } = {}) => {
  const original = String(textoOriginal ?? '').trim().slice(0, 5000);
  const tituloIA = String(raw?.titulo ?? '').replace(/\s+/g, ' ').trim();
  const titulo = (tituloIA || original.split(/[.\n]/)[0].trim() || 'Reporte de soporte').slice(0, 120);
  const prioridad = PRIORIDADES.includes(raw?.prioridad) ? raw.prioridad : 'Media';
  const id = Number(raw?.id_categoria);
  const id_categoria = categorias.some(c => c.id === id) ? id : null;
  return { titulo, descripcion: quitarOrdenDeTicket(original), prioridad, id_categoria };
};

const MARCA_DESTINO =/\n?\s*DESTINO:\s*(insumo|ticket|ninguno)\s*$/i;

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

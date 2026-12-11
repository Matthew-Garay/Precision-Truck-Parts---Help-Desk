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
  const sinOrden = quitarOrdenDeTicket(original);
  const titulo = (tituloIA || sinOrden.split(/[.\n]/)[0].trim() || 'Reporte de soporte').slice(0, 120);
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

// ── Solicitudes de insumo ──────────────────────────────────────────────────

export const sinTildes = (t) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

// Verbos de pedido: "necesito", "pido", "solicito", "hace falta"... (sin tildes, en minúsculas).
const PIDE_SOLICITUD = /\b(pide|pedir|pido|solicita|solicitar|solicito|necesito|requiero|quiero|ocupo|hace falta|se acabo|se termino|reponer|reposicion)\b/;

/** true si la persona pide un material. Un ticket tiene prioridad sobre una solicitud. */
export const esPeticionDeSolicitud = (texto) =>
  PIDE_SOLICITUD.test(sinTildes(texto)) && !esPeticionDeTicket(texto);

// Palabras que no dicen qué material se pide.
const PALABRAS_VACIAS = new Set([
  'para', 'con', 'una', 'uno', 'unos', 'unas', 'del', 'las', 'los', 'que', 'por', 'mas',
  'nuevo', 'nueva', 'favor', 'necesito', 'quiero', 'pido', 'pedir', 'solicitar', 'solicito',
  'ocupo', 'requiero', 'hace', 'falta', 'dame', 'porfa', 'solicitud', 'insumo', 'insumos',
  'este', 'esta', 'estos', 'estas', 'son', 'hay', 'algo', 'cosa', 'tiene', 'tener',
  'pza', 'pzas', 'pieza', 'piezas', 'unidad', 'unidades', 'uds', 'ud', 'rollo', 'rollos',
  'cartucho', 'cartuchos', 'botella', 'botellas', 'paquete', 'paquetes', 'caja', 'cajas',
]);

/** Palabras del texto que sirven para buscar un insumo (sin tildes, sin palabras vacías). */
// Cantidad escrita con unidad: "2 toners", "dos toners", "un toner". Sin unidad no se detecta (queda 1).
const NUMEROS_EN_TEXTO = { un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10 };
const NUMERO = `(\\d{1,3}|${Object.keys(NUMEROS_EN_TEXTO).join('|')})`;
const UNIDAD = 'pzas?|piezas?|unidades?|uds?|rollos?|cartuchos?|botellas?|paquetes?|cajas?|toners?|tonners?|tintas?|cables?|pilas?|baterias?';
const CANTIDAD = new RegExp(`\\b${NUMERO}\\s*(?:${UNIDAD})\\b`);

// Quita solo el número de la cantidad; la palabra del producto ("toner") sí sirve para buscar.
const NUMERO_DE_CANTIDAD = new RegExp(`\\b${NUMERO}(?=\\s*(?:${UNIDAD})\\b)\\s*`, 'g');

// Plural a singular para comparar con el catálogo ("toners" → "toner"), igual que en palabrasDeCatalogo.
const singular = (t) => (t.length >= 5 && t.endsWith('s') && !t.endsWith('ss') ? t.slice(0, -1) : t);

export const palabrasClave = (texto) => [...new Set(
  sinTildes(texto).replace(NUMERO_DE_CANTIDAD, ' ').split(/[^a-z0-9]+/)
    .filter(t => (t.length >= 3 || /\d/.test(t)) && !PALABRAS_VACIAS.has(t))
    .map(singular))].slice(0, 8);

/** Cantidad pedida (1 por defecto, entre 1 y 50). Acepta cifras y palabras ("dos", "tres"). */
export const cantidadDeTexto = (texto) => {
  const m = sinTildes(texto).match(CANTIDAD);
  const n = m ? (/^\d+$/.test(m[1]) ? parseInt(m[1], 10) : NUMEROS_EN_TEXTO[m[1]]) : 1;
  return Math.min(Math.max(n, 1), 50);
};

/** Prioridad: Urgente solo si lo dice; lo demás es Media (la persona la cambia en la tarjeta). */
export const prioridadDeTexto = (texto) => (/\burgente\b/.test(sinTildes(texto)) ? 'Urgente' : 'Media');

/**
 * Insumos que contienen TODAS las palabras útiles del pedido (nombre, marca y modelo).
 * Palabras de contexto que no aparecen en ningún insumo no cuentan. Función pura.
 */
export const insumosQueCubren = (palabras, insumos) => {
  const conjuntos = new Map(insumos.map(i => [
    i,
    new Set(sinTildes([i.nombre, i.marca, i.modelo].join(' ')).split(/[^a-z0-9]+/)),
  ]));
  // Palabras de contexto ("para la oficina", "impresora") no aparecen en ningún insumo: no cuentan.
  const utiles = palabras.filter(p => [...conjuntos.values()].some(s => s.has(p)));
  if (!utiles.length) return [];
  return insumos.filter(i => utiles.every(p => conjuntos.get(i).has(p)));
};

// ── Preguntas sobre el catálogo ("¿de cuál hay?", "¿qué tintas epson hay?") ──

// Preguntas que piden un procedimiento o una causa: no son consultas de catálogo.
const PIDE_PROCEDIMIENTO = /\b(como|por que|porque|cuando|donde|pasos?|sirve para)\b/;
// Describir una falla (no un pedido ni una consulta de stock).
const DESCRIBE_FALLA = /\b(no (imprime|funciona|sirve|enciende|conecta|prende|responde|carga|jala|sale|lee|reconoce)|falla|fallando|atasc\w*|error|se traba|se apaga|parpadea)\b/;

/** true si la persona pregunta qué insumos hay o cuál elegir (no cómo resolver un problema). */
export const esPreguntaDeCatalogo = (texto) => {
  const t = sinTildes(texto);
  if (PIDE_PROCEDIMIENTO.test(t)) return false;
  if (DESCRIBE_FALLA.test(t) && !/\bhay\b/.test(t)) return false;
  return /\?/.test(String(texto ?? ''))
    || /^\s*(cual|cuales|que|hay|tienen|tienes|tenemos|existen?|de cual|de que|cuanto|cuantos|cuantas)\b/.test(t)
    || /\b(hay|tienen|tienes|tenemos|disponibles?|existen?|opciones)\b/.test(t);
};

// Palabras de pregunta: no nombran un insumo.
const PALABRAS_DE_PREGUNTA = new Set([
  'cual', 'cuales', 'que', 'hay', 'tienen', 'tienes', 'tenemos', 'existe', 'existen', 'disponible',
  'disponibles', 'opciones', 'modelo', 'modelos', 'algun', 'alguno', 'algunos', 'tiene', 'sirve',
  'sirven', 'compatible', 'compatibles', 'cuanto', 'cuantos', 'cuantas', 'pedir', 'comprar',
  'impresora', 'impresoras', 'computadora', 'computadoras', 'laptop', 'equipo', 'equipos', 'pc',
]);

/** Palabras que nombran un insumo, en singular ("tintas" → "tinta"). */
export const palabrasDeCatalogo = (texto) => [...new Set(
  sinTildes(texto).replace(NUMERO_DE_CANTIDAD, ' ').split(/[^a-z0-9]+/)
    .filter(t => (t.length >= 3 || /\d/.test(t)) && !PALABRAS_VACIAS.has(t) && !PALABRAS_DE_PREGUNTA.has(t))
    .map(t => (t.length >= 5 && t.endsWith('s') && !t.endsWith('ss') ? t.slice(0, -1) : t)))].slice(0, 6);

/** Puntos de cada insumo según cuántas palabras clave contiene (nombre, marca, modelo y descripción). */
export const puntuarPorPalabras = (palabras, insumos) => insumos.map(i => {
  const set = new Set(sinTildes([i.nombre, i.marca, i.modelo, i.descripcion].join(' ')).split(/[^a-z0-9]+/));
  return { insumo: i, puntos: palabras.filter(p => set.has(p)).length };
});

/**
 * Orden de las opciones de un pedido, de la más probable a la menos probable:
 * 1) las que esta persona ya pidió, 2) las que más se han pedido, 3) las que alcanzan para la cantidad.
 * historico: Map id_insumo -> { total, propias }. Las existencias solo se usan para ordenar; no se muestran.
 * preferido: el id del insumo que la persona ya pidió (solo si es claramente el que más pidió), o null.
 */
export const ordenarOpciones = (insumos, historico = new Map(), cantidad = 1) => {
  const de = (i) => historico.get(i.id_insumo) ?? { total: 0, propias: 0 };
  const ordenados = [...insumos].sort((a, b) =>
    de(b).propias - de(a).propias
    || de(b).total - de(a).total
    || Number(cantidad > a.stock) - Number(cantidad > b.stock)
    || String(a.nombre).localeCompare(String(b.nombre), 'es'));
  const [primero, segundo] = ordenados.map(i => de(i).propias);
  const preferido = primero > 0 && primero > (segundo ?? 0) ? ordenados[0].id_insumo : null;
  return { ordenados, preferido };
};

// ── Historial de tickets: la categoría se aprende de los tickets ya registrados ──

// Palabras de relleno de un ticket: no dicen de qué trata el problema.
const PALABRAS_DE_TICKET = new Set([
  'para', 'desde', 'esta', 'este', 'estos', 'estas', 'porque', 'tengo', 'tiene', 'tienen', 'hace', 'puedo',
  'favor', 'crea', 'crear', 'ticket', 'tiquet', 'reporte', 'levanta', 'levantar', 'problema', 'solo', 'algo',
  'cuando', 'ayuda', 'ayudame', 'urgente', 'alta', 'media', 'baja', 'sigue', 'sigo', 'como', 'hola', 'buenas',
  'buenos', 'dias', 'tardes', 'todo', 'todos', 'toda', 'todas', 'muy', 'mas', 'menos', 'tambien', 'estan',
  'ahora', 'ahorita', 'hoy', 'ayer', 'necesito', 'quiero', 'pueden', 'puede', 'nada', 'sin', 'con', 'del',
  'que', 'por', 'una', 'uno', 'los', 'las', 'hay', 'fue', 'tenemos', 'siempre', 'otra', 'otro',
]);

/** Palabras que describen el problema de un ticket (sin tildes, sin orden de crear ticket ni relleno). */
export const palabrasDeTicket = (texto) => [...new Set(
  sinTildes(quitarOrdenDeTicket(String(texto ?? ''))).split(/[^a-z0-9]+/)
    .filter(t => t.length >= 4 && !/^\d+$/.test(t) && !PALABRAS_DE_TICKET.has(t)))];

/**
 * Categoría que los tickets anteriores asignaron a problemas parecidos.
 * Cada ticket suma puntos por palabras en común con el texto; una categoría se elige
 * solo si gana claramente (al menos el doble de puntos que la siguiente).
 * Devuelve { id_categoria (o null), ejemplos: tickets parecidos, para mostrárselos a Gemini }.
 */
export const categoriaDeHistorial = (texto, tickets = []) => {
  const palabras = new Set(palabrasDeTicket(texto));
  if (!palabras.size) return { id_categoria: null, ejemplos: [] };
  const minimo = Math.min(2, palabras.size);
  const similares = tickets
    .map(t => ({
      titulo: String(t.titulo ?? ''),
      id_categoria: Number(t.id_categoria),
      puntos: palabrasDeTicket(t.titulo).filter(p => palabras.has(p)).length,
    }))
    .filter(t => t.puntos >= minimo)
    .sort((a, b) => b.puntos - a.puntos);
  const votos = new Map();
  for (const s of similares) votos.set(s.id_categoria, (votos.get(s.id_categoria) ?? 0) + s.puntos);
  const [mejor, segundo] = [...votos.entries()].sort((a, b) => b[1] - a[1]);
  const id_categoria = mejor && (!segundo || mejor[1] >= 2 * segundo[1]) ? mejor[0] : null;
  return { id_categoria, ejemplos: similares.slice(0, 8) };
};

/**
 * Ticket abierto de la misma persona, de la misma categoría y con el mismo problema.
 * Sirve para no crear dos veces el mismo ticket. Devuelve el ticket o null.
 */
export const ticketAbiertoSimilar = (texto, abiertos = [], idCategoria) => {
  const palabras = new Set(palabrasDeTicket(texto));
  if (!palabras.size || !idCategoria) return null;
  const minimo = Math.min(2, palabras.size);
  return abiertos.find(t => Number(t.id_categoria) === Number(idCategoria)
    && palabrasDeTicket(t.titulo).filter(p => palabras.has(p)).length >= minimo) ?? null;
};

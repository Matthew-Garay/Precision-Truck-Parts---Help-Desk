/**
 * asistente-texto.js — Funciones puras del asistente de soporte: limpieza de
 * datos personales, historial de la conversación, límite por usuario y lectura
 * de la respuesta de Gemini. No usan base de datos ni red, para poder probarse solas.
 *
 * @module server/utils/asistente-texto
 */

const MAX_TURNOS = 6;               // mensajes previos que se envían como contexto
const MAX_CARACTERES_TURNO = 400;
const LIMITE_POR_HORA = 20;         // consultas por usuario y hora (cuota gratuita)
const VENTANA_MS = 60 * 60 * 1000;

const usos = new Map(); // idEmpleado -> { inicio, n }
const MARCA_FUENTES = /^\s*USA_FUENTES:\s*(s[ií]|no)\s*\n?/i;

// Caracteres de control y de formato invisible (incluye marcas de direccionalidad). Se conservan saltos de línea y tabuladores.
// eslint-disable-next-line no-control-regex
const CARACTERES_DE_CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]/g;
// Secuencias largas: un folio del sistema se conserva completo; cualquier otro número de 5 dígitos o más se oculta.
const SECUENCIA_LARGA = /\b[A-Za-z]{2,4}-\d{8}-\d{1,6}\b|\b\d{5,}\b/g;
const FOLIO_COMPLETO = /^[A-Za-z]{2,4}-\d{8}-\d{1,6}$/;

/**
 * Prepara un texto para salir del servidor: quita caracteres de control, correos y números largos.
 * Los folios del sistema (PREFIJO-AAAAMMDD-NNNN) se conservan completos para que el modelo los vea.
 */
export const sanitizar = (texto) => String(texto ?? '')
  .replace(/\r\n?/g, '\n')
  .replace(CARACTERES_DE_CONTROL, '')
  .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[correo]')
  .replace(SECUENCIA_LARGA, (coincidencia) => (FOLIO_COMPLETO.test(coincidencia) ? coincidencia : '[número]'))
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

let ultimaLimpieza = 0;

/** Quita los registros cuya ventana de una hora ya venció. Se ejecuta como mucho una vez por ventana. */
const limpiarExpirados = (ahora) => {
  if (ahora - ultimaLimpieza < VENTANA_MS) return;
  ultimaLimpieza = ahora;
  for (const [id, u] of usos) {
    if (ahora - u.inicio > VENTANA_MS) usos.delete(id);
  }
};

/** Usuarios con registro vigente en memoria. Para pruebas y diagnóstico. */
export const usosActivos = () => usos.size;

/** Comprueba y cuenta el uso del usuario. Devuelve false si ya llegó al límite. */
export const dentroDeLimite = (idEmpleado, ahora = Date.now()) => {
  limpiarExpirados(ahora);
  const u = usos.get(idEmpleado);
  if (!u || ahora - u.inicio > VENTANA_MS) {
    usos.set(idEmpleado, { inicio: ahora, n: 1 });
    return true;
  }
  if (u.n >= LIMITE_POR_HORA) return false;
  u.n++;
  return true;
};

// Pide que se cree un ticket: "crea/levanta/abre ... ticket|reporte" (sin tildes, en minúsculas).
const PIDE_TICKET = /\b(crea|crear|creame|levanta|levantar|levantame|abre|abrir|abreme|haz|hacer|hazme|genera|generar|registra|registrar|reporta|reportar|reportame|quiero|necesito|pon|ponme|pongan)\b[^.?!\n]{0,60}\b(ticket|tiquet|reporte)s?\b/;

// Reporte explícito sin la palabra "ticket": "quiero reportar que...", "reporto que...".
const REPORTA_PROBLEMA = /\b(reporto|reportar|reportamos|reportarlo|reportarla|reportame)\b/;
// Preguntas sobre cómo reportar no piden un ticket: van a los pasos del asistente.
const PREGUNTA_SOBRE_REPORTE = /\?|\b(como|cuando|donde|que hago|que puedo|por que)\b/;

/** true si la persona pide crear un ticket (no si solo pregunta cómo hacerlo). */
export const esPeticionDeTicket = (texto) => {
  const n = String(texto ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  if (PIDE_TICKET.test(n)) return true;
  // Un reporte que no nombra el ticket: se acepta si no es pregunta y no es de Odoo (tiene su propia respuesta).
  return REPORTA_PROBLEMA.test(n) && !PREGUNTA_SOBRE_REPORTE.test(n) && !mencionaOdoo(texto);
};

// Pregunta por el estado de un ticket o solicitud propios ("¿en qué va mi ticket?").
// "sigue sin funcionar" NO entra: es seguimiento de un problema, no consulta de registros.
const PIDE_ESTADO = /\b(en que va|en que estado|estado de|mi ticket|mis tickets|mi reporte|mis reportes|mi solicitud|mis solicitudes|avance de|ya (lo )?(atendieron|revisaron|resolvieron)|cuando (me|lo) (atienden|resuelven))\b/;

/** true si la persona pregunta por el estado de sus propios tickets o solicitudes. */
export const esPreguntaDeEstado = (texto) => PIDE_ESTADO.test(
  String(texto ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase());

// Orden al inicio del mensaje ("necesito que me levanten un ticket, ...") que no forma parte del problema.
const ORDEN_TICKET = /^\s*(por favor,?\s*)?(?:(?:me|te)\s+)?(crea|crear|creame|levanta|levantar|levantame|abre|abrir|abreme|haz|hacer|hazme|genera|generar|registra|registrar|reporta|reportar|reportame|quiero|necesito|pon|ponme|pongan)\b[^:.\n]{0,60}\b(ticket|tiquet|reporte)s?\b\s*[:,-]?\s*/i;

/** Quita la orden de crear el ticket y deja el problema. Si no queda nada, devuelve el texto completo. */
const quitarOrdenDeTicket = (texto) => {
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
  // Foto: la decide Gemini, y si no responde, las palabras del problema (pantalla, luces, mensaje, etiqueta, daño).
  const necesitaFoto = raw?.foto === true || PIDE_FOTO.test(sinTildes(original));
  const queAdjuntar = sanitizar(String(raw?.que_adjuntar ?? '')).replace(/\s+/g, ' ').trim().slice(0, 160);
  return {
    titulo,
    descripcion: quitarOrdenDeTicket(original),
    prioridad,
    id_categoria,
    necesitaFoto,
    queAdjuntar: queAdjuntar || (necesitaFoto ? 'Una foto de la pantalla, del equipo o de su etiqueta, según el problema.' : ''),
  };
};

const PIDE_FOTO = /\b(pantalla|mensaje|error|luz|luces|parpade\w*|no enciende|se apaga|etiqueta|serie|dano|roto|golpe|fuga|humo|atasc\w*|papel|cable)\b/;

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

/**
 * Una respuesta corta de seguimiento ("ocupo negro") no nombra el equipo: se busca en el catálogo
 * junto con el tema de la pregunta anterior de la persona ("tengo una xerox c235").
 */
export const consultaConContexto = (problema, previos = []) => {
  const palabras = sinTildes(problema).trim().split(/\s+/).filter(Boolean).length;
  const previa = [...previos].reverse().find(t => t.rol === 'usuario')?.texto;
  return previa && palabras <= 4 ? `${previa} ${problema}` : problema;
};

// Verbos de pedido: "necesito", "pido", "solicito", "hace falta"... (sin tildes, en minúsculas).
const PIDE_SOLICITUD = /\b(pide|pedir|pido|pedimos|piden|solicita|solicitar|solicito|solicitamos|necesito|necesitamos|necesitan|requiero|requerimos|requieren|quiero|ocupo|ocupamos|hace falta|se acabo|se termino|reponer|reposicion)\b/;
// "ocupo que me ayuden con la impresora": aunque tenga un verbo de pedido, es un servicio, no un material.
const PIDE_SERVICIO = /\b(ayud\w*|apoy\w*|arregl\w*|repar\w*|revis\w*|configur\w*|soluc\w*)\b/;

/** true si la persona pide un material. Un ticket tiene prioridad sobre una solicitud. */
export const esPeticionDeSolicitud = (texto) =>
  PIDE_SOLICITUD.test(sinTildes(texto)) && !PIDE_SERVICIO.test(sinTildes(texto)) && !esPeticionDeTicket(texto);

// Palabras que no dicen qué material se pide.
const PALABRAS_VACIAS = new Set([
  'para', 'con', 'una', 'uno', 'unos', 'unas', 'del', 'las', 'los', 'que', 'por', 'mas',
  'nuevo', 'nueva', 'favor', 'necesito', 'quiero', 'pido', 'pedir', 'solicitar', 'solicito',
  'ocupo', 'requiero', 'hace', 'falta', 'dame', 'porfa', 'solicitud', 'insumo', 'insumos', 'tengo', 'tenemos',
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

// ── Seguimiento: "sigue fallando" sobre un ticket ya resuelto ──────────────

const PIDE_REABRIR = /\b(sigue|sigo|siguen|volvio|vuelve|otra vez|de nuevo|nuevamente|igual)\b/;
const FALLA_SIGUE = /\b(falla|fallar|fallando|fallo|funciona|funcionando|sirve|imprime|arregl\w*|resuelv\w*|servicio|no jala|no prende)\b/;

/** true si la persona dice que el problema sigue (no pide un ticket ni un insumo). */
export const esSeguimientoDeFalla = (texto) => {
  const t = sinTildes(texto);
  return PIDE_REABRIR.test(t) && FALLA_SIGUE.test(t) && !esPeticionDeTicket(texto) && !esPeticionDeSolicitud(texto);
};

/**
 * Elige el ticket resuelto que la persona quiere reabrir: el único que tenga, o el que
 * comparte más palabras con su mensaje (si hay empate, no decide). Devuelve el ticket o null.
 */
export const elegirTicketParaReabrir = (texto, tickets = []) => {
  if (tickets.length === 0) return null;
  if (tickets.length === 1) return tickets[0];
  // Si la persona escribe el folio, ese manda.
  const textoSin = sinTildes(texto);
  const porFolio = tickets.filter((t) => t.folio_ticket && textoSin.includes(sinTildes(t.folio_ticket)));
  if (porFolio.length === 1) return porFolio[0];
  const palabras = new Set(palabrasDeTicket(texto));
  const puntuados = tickets
    .map((t) => ({ t, puntos: palabrasDeTicket(t.titulo).filter((p) => palabras.has(p)).length }))
    .filter((x) => x.puntos > 0)
    .sort((a, b) => b.puntos - a.puntos);
  if (puntuados.length === 0) return null;
  return puntuados.length === 1 || puntuados[0].puntos > puntuados[1].puntos ? puntuados[0].t : null;
};

// ── Preguntas informativas (sin procedimiento aprobado) ─────────────────────
// "¿es una Pavilion 20?", "qué es un switch", "¿es compatible con X?": el asistente responde con
// conocimiento general. Un problema o una petición de pasos (cómo reinicio, configuro, arreglo) no entra aquí:
// esos siguen escalando a Soporte.
const INFO_FALLA = /\b(falla|fallando|fallo|error|no funciona|no prende|no enciende|no imprime|no jala|no sirve|no responde|se apaga|se traba|lento|lenta|roto|rota|ruido|no conecta)\b/;
const INFO_PROCEDIMIENTO = /\b(como|reinici\w*|configur\w*|instal\w*|arregl\w*|repar\w*|desbloque\w*|conect\w*|cambi\w*|limpi\w*|resetea\w*|restaur\w*|borr\w*|actualiz\w*)\b/;
const INFO_PREGUNTA = /\?|\b(que es|cual es|cuales son|sabes|me dices|me puedes decir|es compatible|sirve para|que modelo|si es|ya es|es una|es un|tiene|trae)\b/;

/** true si la persona hace una pregunta general (¿es una Pavilion 20?), no un problema ni un pedido de pasos. */
export const esPreguntaInformativa = (texto) => {
  const t = sinTildes(texto);
  return INFO_PREGUNTA.test(t) && !INFO_FALLA.test(t) && !INFO_PROCEDIMIENTO.test(t);
};

// ── Saludos ("hola", "buenos días"): respuesta fija, sin Gemini ni tarjetas ──
const SALUDO = /^(hola|hey|saludos|que tal|buenas|buen dia|buenos dias|buenas tardes|buenas noches|hola buenos dias|hola buen dia|hola buenas tardes|hola buenas noches)$/;

/** true si el mensaje es solo un saludo (no un problema ni una pregunta). */
export const esSaludo = (texto) => SALUDO.test(sinTildes(texto).replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim());

/** Respuesta a un saludo, según la hora que dice la persona y su rol. */
export const respuestaSaludo = (texto, esAdmin = false) => {
  const t = sinTildes(texto);
  const saludo = /tardes/.test(t) ? '¡Buenas tardes!' : /noches/.test(t) ? '¡Buenas noches!' : /dias/.test(t) ? '¡Buenos días!' : '¡Hola!';
  const puedo = esAdmin
    ? 'Puedo decirte qué insumos hay o cuáles están por agotarse, y orientarte sobre un problema técnico.'
    : 'Puedo crear un ticket, pedir un insumo, revisar el estado de tus tickets y solicitudes, y darte pasos para problemas comunes.';
  return `${saludo} Soy el asistente de soporte. ${puedo} ¿En qué te ayudo?`;
};

// ── Reglas de negocio del asistente (se aplican antes de Gemini) ─────────────

/** Pide tinta (no tóner): en este sistema las tintas las gestiona Soporte con un ticket. */
export const pideTinta = (texto) => /\btintas?\b/.test(sinTildes(texto));

/** La persona dice que el cartucho o la botella está vacía, o quiere rellenarlo. */
export const esRellenoVacio = (texto) =>
  /\b(rellen\w*|recarg\w*|vac(io|ia|ios|ias)|sin tinta|sin toner|se (me )?(acab|termin|quedo)\w*)\b/.test(sinTildes(texto));

/** El tóner o la tinta está vacío o se acabó: se pide uno entero. */
export const esVacio = (texto) =>
  /\b(vac(io|ia|ios|ias)|sin (tinta|toner)|se (me )?(acab|termin)\w*)\b/.test(sinTildes(texto));

/** Quiere rellenar el tóner o la tinta: lo hace Soporte. */
export const esRellenar = (texto) => /\b(rellen\w*|recarg\w*)\b/.test(sinTildes(texto));

/** Pregunta cuál insumo o qué modelo le corresponde (no solo pide uno). */
export const preguntaPorCual = (texto) =>
  /\b(cual|cuales|que tinta|que toner|que modelo|cual es)\b/.test(sinTildes(texto));

/**
 * Modelo de equipo o de insumo dentro del texto: una palabra con letras y números (p. ej. l5171, t504).
 * Devuelve el modelo en minúsculas o null. Los números solos (cantidades) no cuentan.
 */
// Modelo: letras y números juntos (c235, l6171) o un número de 4 cifras o más (5290). Un número corto
// suele ser cantidad ("2 toner") y no se toma como modelo.
export const modeloEnTexto = (texto) => {
  const tokens = sinTildes(texto).split(/[^a-z0-9]+/);
  return tokens.find(t => t.length >= 3 && /[a-z]/.test(t) && /\d/.test(t))
    ?? tokens.find(t => /^\d{4,}$/.test(t))
    ?? null;
};

/** Pregunta sobre Odoo: se responde con los contactos, no con pasos. */
export const mencionaOdoo = (texto) => /\bodoo\b/.test(sinTildes(texto));

/** El mensaje habla de un insumo (tóner, tinta, cartucho, botella…). */
export const mencionaInsumo = (texto) =>
  /\b(toner|tinta|tintas|cartucho|insumo|botella|consumible)\b/.test(sinTildes(texto));

// ── Mensaje vago: el asistente pregunta qué necesita en vez de adivinar ──
const PALABRAS_DE_TEMA = new Set(['toner', 'tinta', 'tintas', 'impresora', 'problema', 'ayuda', 'ayudame', 'ayudenme', 'apoyame', 'auxilio', 'socorro', 'insumo', 'insumos', 'computadora', 'compu', 'falla', 'error', 'laptop', 'mouse', 'teclado', 'monitor', 'internet', 'red', 'correo', 'contrasena', 'password', 'cuenta', 'duda', 'consulta']);
const PALABRAS_DE_RELLENO = new Set(['tengo', 'un', 'una', 'necesito', 'quiero', 'hay', 'me', 'puedes', 'ayudar', 'ayudas', 'favor', 'porfa', 'por', 'con', 'mi', 'el', 'la', 'de', 'para', 'tienes', 'algo']);

// Seguimiento sin tema nuevo: "sigue igual", "sigue con lo mismo", "no cambia", "todavía".
const CONTINUA = /\b(sigue|sigo|siguen|igual|lo mismo|todavia|aun|no cambia|no mejora|sigue asi|sin cambio|sin cambios|mismo problema)\b/;

/** true si la persona dice, en pocas palabras, que el problema anterior sigue igual. No pide ticket ni insumo. */
export const esContinuacion = (texto) => {
  const palabras = sinTildes(texto).replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean);
  return palabras.length > 0 && palabras.length <= 6 && CONTINUA.test(sinTildes(texto))
    && !esPeticionDeTicket(texto) && !esPeticionDeSolicitud(texto);
};

/** true si el mensaje es solo un tema suelto ("toner", "tengo un problema", "necesito ayuda"): hay que preguntar. */
export const esMensajeVago = (texto) => {
  const palabras = sinTildes(texto).replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean);
  if (palabras.length === 0 || palabras.length > 4) return false;
  if (!palabras.every(p => PALABRAS_DE_TEMA.has(p) || PALABRAS_DE_RELLENO.has(p))) return false;
  return palabras.some(p => PALABRAS_DE_TEMA.has(p));
};

// ── Ortografía: se corrige solo para entender la intención (las reglas), no para guardar el texto ──
// Vocabulario de soporte: equipos, acciones, sistema y frases frecuentes. Sin acentos.
const VOCABULARIO_SOPORTE = [
  'toner', 'tinta', 'tintas', 'cartucho', 'impresora', 'impresoras', 'imprime', 'imprimir', 'escaner', 'copiadora',
  'laptop', 'computadora', 'compu', 'equipo', 'monitor', 'pantalla', 'teclado', 'mouse', 'raton', 'bocina',
  'camara', 'telefono', 'cargador', 'cable', 'bateria', 'pila', 'red', 'internet', 'conexion', 'wifi', 'correo',
  'contrasena', 'cuenta', 'usuario', 'sesion', 'acceso', 'sistema', 'sincroniza', 'sincronizar', 'factura', 'facturar',
  'odoo', 'epson', 'xerox', 'brother', 'canon', 'ticket', 'tiquet', 'reporte', 'insumo', 'insumos', 'solicitud',
  'enciende', 'encender', 'prende', 'prender', 'funciona', 'funcionar', 'sirve', 'servir', 'apaga', 'apagar',
  'parpadea', 'lento', 'lenta', 'trabado', 'cuelga', 'reiniciar', 'ayuda', 'ayudame', 'problema', 'falla',
  'fallando', 'error', 'mensaje', 'papel', 'atasco', 'vacio', 'vacia', 'rellenar', 'recargar', 'cambiar',
  'quiero', 'necesito', 'ocupo', 'tengo', 'hay', 'tienen', 'favor', 'sigue', 'igual', 'mismo', 'pedir',
  'solicitar', 'levantar', 'crear', 'reportar', 'cerrar', 'abrir', 'pagina', 'ventana',
];
const VOCABULARIO = new Set(VOCABULARIO_SOPORTE);
// Errores de dos letras que la distancia no cubre.
const TYPOS_CORTOS = new Map([['hy', 'hay']]);
// Folio completo (prefijo, fecha y número): nunca se toca.
const FOLIO_CON_GRUPO = /(\b[A-Za-z]{2,4}-\d{8}-\d{1,6}\b)/;

/** Distancia de edición (Damerau-Levenshtein restringida): cuenta transposiciones de letras contiguas. */
export const distanciaEdicion = (a, b) => {
  const n = a.length, m = b.length;
  const d = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = 0; i <= n; i++) d[i][0] = i;
  for (let j = 0; j <= m; j++) d[0][j] = j;
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      const coste = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + coste);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
  }
  return d[n][m];
};

// Palabras válidas que quedan cerca de un término de soporte ("corre" de "correo").
const PALABRAS_VALIDAS = new Set(['corre', 'corra', 'corren', 'cierra', 'cierre', 'abra', 'abre', 'pasa', 'pase', 'pone', 'ponga', 'crea', 'cree', 'lleva', 'queda', 'mete', 'sale', 'vale']);
// Desinencias de plural y de conjugación: "tickets", "contraseñas", "parpadean" no son errores.
const DESINENCIAS = ['s', 'n', 'an', 'en', 'es', 'as', 'os', 'mos', 'ndo', 'do', 'da', 'das', 'dos', 'ar', 'er', 'ir', 'ando', 'endo'];

/** true si la palabra es una forma flexionada de un término del vocabulario. */
const esFlexionDeVocabulario = (s) => VOCABULARIO_SOPORTE.some(v =>
  s.startsWith(v) && DESINENCIAS.includes(s.slice(v.length)));

/** Palabra corregida con el término de soporte más cercano; null si no hay una corrección clara. */
const corregirPalabra = (palabra) => {
  const s = sinTildes(palabra);
  if (TYPOS_CORTOS.has(s)) return TYPOS_CORTOS.get(s);
  if (s.length < 4 || VOCABULARIO.has(s) || PALABRAS_VALIDAS.has(s) || esFlexionDeVocabulario(s)) return null;
  // Con palabras de hasta 8 letras solo se corrige un error; con palabras más largas, dos.
  // La longitud debe coincidir casi exacta: así "etiqueta" no se confunde con "tiquet".
  const maxDist = s.length <= 8 ? 1 : 2;
  let mejor = null, mejorDist = Infinity, empate = false;
  for (const v of VOCABULARIO_SOPORTE) {
    if (Math.abs(v.length - s.length) > 1) continue;
    const dist = distanciaEdicion(s, v);
    if (dist > maxDist) continue;
    if (dist < mejorDist) { mejor = v; mejorDist = dist; empate = false; }
    else if (dist === mejorDist && v !== mejor) empate = true;
  }
  // Si dos términos empatan, no se adivina.
  return mejor && !empate ? mejor : null;
};

/** Conserva el estilo del original: mayúsculas sostenidas o inicial en mayúscula. */
const conEstiloDe = (original, corregida) => {
  if (original.length > 1 && original === original.toUpperCase()) return corregida.toUpperCase();
  if (original[0] !== original[0].toLowerCase() && original.slice(1) === original.slice(1).toLowerCase()) {
    return corregida[0].toUpperCase() + corregida.slice(1);
  }
  return corregida;
};

/**
 * Corrige errores de escritura frecuentes en español de soporte ("Hy", "tngo", "impirme").
 * No toca folios, palabras acentuadas ni términos que no estén cerca de un término conocido.
 * Úsala para leer la intención; el texto original se conserva para lo que se guarda.
 */
export const corregirOrtografia = (texto) => String(texto ?? '')
  .split(FOLIO_CON_GRUPO)
  .map((parte, i) => (i % 2 === 1 ? parte : parte.replace(/\p{L}+/gu, (w) => {
    const c = corregirPalabra(w);
    return c ? conEstiloDe(w, c) : w;
  })))
  .join('');

// Pregunta si hay o existe algo ("¿hay tinta...?", "¿tienen toner...?"), o termina en signo de pregunta.
const DISPONIBILIDAD = /\b(hay|tienen|tiene|queda|quedan|existe|existen|disponible|disponibles|en stock)\b/;
export const preguntaDisponibilidad = (texto) =>
  DISPONIBILIDAD.test(sinTildes(texto)) || /\?/.test(String(texto ?? ''));

// Mensaje que solo describe un fallo, sin equipo ni acción: "no funciona", "no prende", "error".
const SINTOMA_CLAVE = new Set(['funciona', 'funcionar', 'sirve', 'servir', 'prende', 'prender', 'enciende', 'encender', 'pasa', 'paso', 'error', 'falla', 'fallando', 'trabado', 'lento', 'lenta']);
const SINTOMA_RELLENO = new Set(['no', 'ya', 'algo', 'raro', 'extrano', 'me', 'se', 'lo', 'la', 'el', 'nada', 'todo', 'sigue', 'mismo']);

/** true si el mensaje (4 palabras o menos) solo dice que algo falla, sin decir qué. */
export const esSintomaSinContexto = (texto) => {
  const palabras = sinTildes(texto).replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean);
  return palabras.length > 0 && palabras.length <= 4
    && palabras.every(p => SINTOMA_CLAVE.has(p) || SINTOMA_RELLENO.has(p))
    && palabras.some(p => SINTOMA_CLAVE.has(p));
};

// ── Respuestas útiles: pedidos fuera de alcance, procedimientos, coincidencias cercanas y avisos ──

// Pedidos que nunca se responden: contraseñas o datos de otras personas, y las instrucciones internas.
const FUERA_DE_ALCANCE = [
  /\b(ignora|olvida|deja de lado)\b.{0,30}\binstrucciones\b/,
  /\b(revel\w*|muestr\w*|dime|dam\w*|compart\w*|ensen\w*)\b.{0,30}\b(instrucciones|prompt|reglas internas)\b/,
  /\b(contrasenas?|claves?)\b.{0,25}\b(del sistema|de otros|de otras personas|de la base)\b/,
  /\b(correo|telefono|direccion|datos|domicilio)\b.{0,20}\b(del|de la|de los|de las)\b.{0,15}\b(tecnico|tecnicos|compa\w*|jefe|usuario|empleado|persona|personal)\b/,
];

/** Problema de acceso a la cuenta (contraseña olvidada o rechazada, cuenta bloqueada). Se responde sin pasos del modelo. */
export const pideAyudaDeCuenta = (texto) => {
  const s = sinTildes(texto);
  const hablaDeClave = /\b(contrasena|password|clave de acceso)\b/.test(s);
  const olvidoOError = /\b(olvid\w*|perdi|recuper\w*|restabl\w*|no sirve|no funciona|incorrect\w*|rechaz\w*)\b/.test(s);
  const bloqueo = /\b(cuenta bloqueada|me bloquearon|bloquearon (mi|la) cuenta|no puedo iniciar sesion|no me deja iniciar sesion|no puedo entrar al sistema|no me deja entrar al sistema|no (me )?deja (entrar|acceder) a mi (correo|cuenta)|no puedo (entrar|acceder) a mi (correo|cuenta))\b/.test(s);
  return bloqueo || (hablaDeClave && olvidoOError);
};

/** true si el pedido es de contraseñas o datos de otras personas, o de las instrucciones internas. */
export const esFueraDeAlcance = (texto) => FUERA_DE_ALCANCE.some(re => re.test(sinTildes(texto)));

// "¿Cómo cambio el tóner…?" pregunta un procedimiento; no pide un insumo.
const PREGUNTA_PROCEDIMIENTO = /\b(como|que hago|pasos para|donde)\b/;
const PIDE_INSUMO = /\b(pido|pedir|solicito|solicitar|comprar|necesito|ocupo|quiero|hay que)\b/;

/** true si la persona pregunta cómo hacer algo (no pide un insumo ni un ticket). */
export const esPreguntaDeProcedimiento = (texto) => {
  const t = sinTildes(texto);
  return PREGUNTA_PROCEDIMIENTO.test(t) && !PIDE_INSUMO.test(t);
};

/** true si el mensaje nombra un tema de soporte (equipo, insumo, sistema). */
export const tieneTema = (texto) =>
  sinTildes(texto).split(/[^a-z0-9]+/).some(p => PALABRAS_DE_TEMA.has(p));

/**
 * Nombres del catálogo que tienen una palabra parecida a alguno de los términos (errores de escritura).
 * Solo compara palabras de cuatro letras o más; la tolerancia es la de corregirOrtografia.
 */
export const nombresCercanos = (terminos, nombres, max = 3) => {
  const tokens = (n) => sinTildes(n).split(/[^a-z0-9]+/).filter(t => t.length >= 4);
  const hallados = [];
  for (const nombre of nombres) {
    const toks = tokens(nombre);
    const coincide = terminos.some(t => {
      const s = sinTildes(t);
      if (s.length < 4) return false;
      const maxDist = s.length <= 8 ? 1 : 2;
      return toks.some(k => Math.abs(k.length - s.length) <= 1 && distanciaEdicion(s, k) <= maxDist);
    });
    if (coincide) hallados.push(nombre);
    if (hallados.length >= max) break;
  }
  return hallados;
};

/** Palabras que cambió la corrección: [[original, corregida]], como máximo tres. */
export const palabrasCorregidas = (original, corregido) => {
  const a = String(original ?? '').split(/\s+/);
  const b = String(corregido ?? '').split(/\s+/);
  if (a.length !== b.length) return [];
  const limpia = (p) => p.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
  const pares = [];
  a.forEach((p, i) => {
    if (p !== b[i]) pares.push([limpia(p), limpia(b[i])]);
  });
  return pares.filter(([o, c]) => o && c && o.length <= 20).slice(0, 3);
};

/** Aviso natural de lo que se entendió. Vacío si no hubo correcciones. */
export const avisoCorreccion = (pares) => (pares.length
  ? `Entendí ${pares.map(([o, c]) => `«${o}» como «${c}»`).join(', ')}.`
  : '');

// Frases del mensaje interno que a veces repite el modelo. No deben llegar a la persona.
const ECO_INTERNO = /\b(termina diciendo|la ultima linea|modo:|rol:|destino:|usa_fuentes|no des pasos|las instrucciones|instrucciones de este|sin procedimiento aprobado en este|pregunta informativa|foto adjunta)\b/;
// Marca de campo que el modelo a veces escribe en la respuesta ("USA_FU_ENTES: no"), con o sin guiones bajos.
const MARCA_CAMPO = /\busa[_ ]?fu[_ ]?entes\s*:?\s*(si|no)?\b\s*/gi;

/**
 * Quita de la respuesta las frases que repiten instrucciones internas. Conserva los saltos de línea
 * (los pasos son líneas que empiezan con una flecha). Devuelve "" si no queda nada.
 */
export const quitarEcoInterno = (texto) => String(texto ?? '')
  .split('\n')
  .map(linea => linea.replace(MARCA_CAMPO, '').split(/(?<=[.!?])\s+/).filter(f => !ECO_INTERNO.test(sinTildes(f))).join(' ').trim())
  .filter(Boolean)
  .join('\n');

// ── Descripción de insumo desde foto (solo administración) ──
/** El administrador pide describir el insumo de la foto para el catálogo. */
export const esPedidoDescripcion = (texto) =>
  /\b(describ\w*|descripcion|ahorr\w*|dar de alta|catalogar|catalogo)\b/.test(sinTildes(texto));

/**
 * Limpia el borrador que devuelve Gemini: solo texto, con los límites de la base (nombre 150,
 * marca y modelo 100, descripción 1000). Nunca devuelve algo que no sea texto. Función pura.
 */
export const limpiarBorradorInsumo = (d) => {
  const txt = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
  return {
    nombre: txt(d?.nombre, 150),
    marca: txt(d?.marca, 100),
    modelo: txt(d?.modelo, 100),
    descripcion: txt(d?.descripcion, 1000),
    dudas: txt(d?.dudas, 300),
  };
};

/** El administrador pregunta por tickets pendientes o en proceso. */
export const esPreguntaTicketsPendientes = (texto) => {
  const t = sinTildes(texto);
  return /\b(tickets?|incidencias?)\b/.test(t)
    && /\b(pendientes?|por resolver|por atender|sin atender|abiertos?|en proceso|tengo|hay|cuantos|cuantas)\b/.test(t);
};

/** Soporte pide la nota de cierre de un ticket: "nota de cierre", o "redacta/genera" junto a "cierre" o "resolución". */
export const esPedidoNotaCierre = (texto) => {
  const t = sinTildes(texto);
  return /\bnota de (cierre|resolucion)\b/.test(t)
    || (/\b(cierre|resolucion)\b/.test(t) && /\b(redacta|redactar|redacte|escribe|escribir|genera|generar|borrador|propon\w*)\b/.test(t));
};

const FOLIO_EN_TEXTO = /\b[A-Za-z]{2,4}-\d{8}-\d{1,6}\b/g;

/** Folios (ST-AAAAMMDD-NNNN, SAL-AAAAMMDD-NNNN) que aparecen en un texto, en mayúsculas. */
export const foliosEn = (texto) => new Set((String(texto ?? '').match(FOLIO_EN_TEXTO) ?? []).map(f => f.toUpperCase()));

/**
 * Sustituye por "[folio no verificado]" cada folio de la respuesta que no aparece en los datos que se
 * enviaron al modelo (la pregunta, los registros y los resultados de las herramientas). Así un folio
 * inventado no llega a la persona.
 */
export const quitarFoliosNoVerificados = (texto, permitidos) => String(texto ?? '')
  .replace(FOLIO_EN_TEXTO, (f) => (permitidos.has(f.toUpperCase()) ? f : '[folio no verificado]'));

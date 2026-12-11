/**
 * asistente.js — Pasos para resolver un problema, con Gemini.
 *
 * Flujo: busca en la base de conocimiento los artículos y manuales que
 * correspondan al problema, y pide a Gemini una lista corta de pasos usando
 * solo esos textos. Si no hay material, Gemini da pasos generales y se marca así.
 *
 * Privacidad: antes de enviar, se quitan correos y números largos (p. ej.
 * número de empleado o de serie). La clave va solo en server/.env (GEMINI_API_KEY).
 * Las funciones puras (limpieza, historial, límite, lectura de la respuesta)
 * están en server/utils/asistente-texto.js.
 *
 * @module server/services/asistente
 * @exports pasosParaProblema, configurado, fuentesPara, llamarGemini
 */
import Conocimiento from './conocimiento.js';
import pool from '../config/db.js';
import { buscar, fragmento, normalizar as normalizarBusqueda, terminos } from '../utils/busqueda-conocimiento.js';
import { sanitizar, historialSeguro, dentroDeLimite, interpretarRespuesta, extraerDestino, leerJson, normalizarBorrador, esPreguntaDeEstado, palabrasClave, cantidadDeTexto, prioridadDeTexto, insumosQueCubren, palabrasDeCatalogo, puntuarPorPalabras, sinTildes, categoriaDeHistorial, ordenarOpciones } from '../utils/asistente-texto.js';
import { STOCK_BAJO } from '../utils/stock.js';

const MODELO = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
const TIMEOUT_MS = 30000;
const MAX_FUENTES = 3;
const MAX_CARACTERES_FUENTE = 1500;

export const configurado = () => Boolean(process.env.GEMINI_API_KEY);

/** Artículos y manuales publicados que mejor responden al problema. */
export const fuentesPara = async (problema) => {
  const docs = (await Conocimiento.indice()).filter(d => d.publicado !== false);
  // Una fuente con una sola palabra en común suele ser irrelevante (p. ej. "computadora"
  // sola). Con dos o más palabras en la pregunta, la fuente debe cubrir al menos dos.
  const minimo = Math.min(2, terminos(problema).length);
  // buscar() quita el cuerpo del resultado: se toma del índice por id y tipo.
  return buscar(docs, problema, { limite: MAX_FUENTES })
    .filter(r => r.coincidencias >= minimo)
    .map(r => ({
    ...r,
    cuerpo: docs.find(d => d.id === r.id && d.tipo === r.tipo)?.cuerpo ?? r.fragmento ?? '',
  }));
};

const instruccion = `Eres el asistente de soporte técnico de Precision HelpDesk.
Responde en español. La PRIMERA línea debe ser exactamente "USA_FUENTES: si" si los pasos salen de las FUENTES, o "USA_FUENTES: no" si no hay fuentes útiles y das pasos generales.
Formato: primero una frase corta que resume el problema o la respuesta. Después una lista numerada de 3 a 6 pasos breves (una acción por paso). Puedes usar **negrita** solo para nombres de botones o pantallas. No uses títulos ni tablas. No inventes datos.
Si hay CATÁLOGO con insumos, recomienda UNO solo: el que coincide con el modelo exacto si aparece; si no, el de mejor coincidencia. Escribe su nombre exacto y di por qué (modelo o marca). Si hay otras opciones, menciónalas en una frase. Si el ROL es empleado, di que puede pedirlo escribiendo algo como "necesito 2 toner xerox magenta" (el asistente le propone la solicitud para confirmarla) o desde Gestión de Insumos > Nueva Solicitud. Si el ROL es administrador, di que Soporte o el encargado los solicita y que se entregan desde Inventario. No des pasos de revisar etiquetas cuando el CATÁLOGO ya responde, y no añadas pasos después de la lista de insumos.
Si el CATÁLOGO dice que ningún insumo coincide, dilo claramente y sugiere reportarlo a Soporte para que revise el modelo (ROL empleado: crear un ticket; ROL administrador: asignarlo a un técnico desde Incidencias).
Si el CATÁLOGO dice que un modelo NO aparece registrado, o que ningún insumo cubre todo lo pedido, no recomiendes ninguno: no afirmes que sirve, dilo y pide confirmar con Soporte antes de pedirlo.
Si el ROL es administrador y preguntan qué comprar o por existencias, responde con los nombres exactos de los insumos del INVENTARIO (con sus existencias). Si preguntan qué reponer o comprar, empieza por los de existencias 0 y luego los de existencias 1, máximo 15 nombres, y di cuántos hay en total. En ese caso no des pasos genéricos y puedes usar más de 6 líneas. No inventes precios, proveedores ni cantidades que no aparezcan en el INVENTARIO.
Si el ROL es empleado y preguntan por existencias, di en una frase que no puedes mostrar existencias y que pueden pedir el insumo en Gestión de Insumos > Nueva Solicitud.
Si el ROL es administrador, nunca digas que cree un ticket ni que pida un insumo: el administrador no crea tickets ni solicitudes. Para un problema técnico di que lo asigne a un técnico de Soporte desde Incidencias (DESTINO: ticket). Para material, di que se entregue desde Inventario (DESTINO: insumo).
PANTALLAS reales (usa solo estos nombres; no inventes botones, enlaces ni menús). Empleado: Nuevo Reporte (crear un ticket), Historial de Incidencias (ver sus tickets), Gestión de Insumos (Nueva Solicitud), Manuales de Incidencias, Configuración. Administrador: Dashboard, Historial de Incidencias, Historial de Insumos, Inventario, Rendimiento Técnicos, Personal, Manuales de Incidencias, Configuración. Inicio de sesión: Recuperar contraseña (se envía un código al correo).
Si hay MIS REGISTROS y la persona pregunta por su ticket o solicitud, responde con el estatus real de esos registros; no des pasos genéricos. Si el registro que busca no aparece, dilo y sugiere revisar Historial de Incidencias.
Si hay CONVERSACIÓN PREVIA, úsala para entender mensajes de seguimiento (por ejemplo "sigue sin funcionar"), pero responde solo al último mensaje del usuario.
Al final, en la ÚLTIMA línea, escribe exactamente una de estas tres opciones:
DESTINO: insumo (si la persona necesita un material, tóner, tinta, cable u otro consumible que se pide)
DESTINO: ticket (si es un problema técnico que hay que reportar a Soporte)
DESTINO: ninguno (si no aplica ninguna de las dos)
Nunca des pasos que pidan abrir el equipo, quitar piezas, cambiar voltajes o configuraciones de hardware. En ese caso di que se reporte a Soporte y usa DESTINO: ticket.
No pidas ni repitas datos personales. No respondas nada que no sea de soporte.`;

/**
 * Resumen de inventario para administración: insumos activos sin stock o con stock bajo,
 * con el mismo límite que las alertas. Solo lectura. Devuelve '' si no hay nada que mostrar.
 */
export const inventarioParaAdmin = async () => {
  const [[resumen]] = await pool.query(
    `SELECT COUNT(*) AS total,
            SUM(stock = 0) AS sin_stock,
            SUM(stock > 0 AND stock <= ?) AS bajo
       FROM insumo WHERE activo = 1`,
    [STOCK_BAJO]
  );
  const [filas] = await pool.query(
    `SELECT i.nombre, i.marca, i.modelo, i.stock, c.nombre_categoria AS categoria
       FROM insumo i JOIN categoria c ON c.id_categoria = i.id_categoria
      WHERE i.activo = 1 AND i.stock <= ?
      ORDER BY i.stock, c.nombre_categoria, i.nombre
      LIMIT 80`,
    [STOCK_BAJO]
  );
  if (!resumen?.total) return '';
  const lineas = filas.map(f =>
    `- ${f.nombre}${f.marca ? ` (${f.marca}${f.modelo ? ' ' + f.modelo : ''})` : ''} · ${f.categoria} · existencias: ${f.stock}`);
  return `INVENTARIO (activos: ${resumen.total}; sin stock: ${resumen.sin_stock}; stock bajo: ${resumen.bajo}):\n` +
    (lineas.length ? lineas.join('\n') : 'Sin insumos sin stock ni con stock bajo.');
};

// Palabras que no sirven para buscar un insumo concreto (son de categoría o de relleno).
const PALABRAS_GENERICAS = new Set([
  'que', 'para', 'como', 'los', 'las', 'del', 'con', 'por', 'una', 'uno', 'unos', 'hay', 'tiene', 'tienen',
  'sirve', 'compatible', 'compatibles', 'necesito', 'quiero', 'donde', 'cual', 'son', 'el', 'la', 'de', 'en',
  'toner', 'tinta', 'cartucho', 'ribbon', 'insumo', 'insumos', 'consumible', 'consumibles', 'existencia', 'existencias',
]);

const normalizar = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/**
 * Busca en el catálogo los insumos que coinciden con las palabras del problema
 * (nombre, marca, modelo o descripción). Empleados solo ven insumos visibles y sin existencias.
 * Devuelve null si el problema no tiene palabras buscables.
 */
// Palabras que indican que la persona busca un material (no un problema técnico).
const INTENCION_INSUMO = /\b(toner|tinta|cartucho|ribbon|cinta|cable|bateria|pila|papel|etiqueta|insumo|insumos|comprar|pedir|solicitar|existencia|existencias|stock|reponer|reposicion|consumible|consumibles|removedor|limpiador|mouse|teclado|cargador)\b/;

export const catalogoParaProblema = async (problema, esAdmin) => {
  const norm = normalizar(problema);
  // Tokens de 2 letras (p. ej. "mi") dan falsos positivos por subcadena ("Memoria", "Premium"): se descartan salvo que tengan número.
  const tokens = [...new Set(norm.split(/[^a-z0-9]+/)
    .filter(t => (t.length >= 3 || /\d/.test(t)) && !PALABRAS_GENERICAS.has(t)))].slice(0, 5);
  // Solo se busca si pide un material o si trae un modelo (letras y números, p. ej. l6171).
  const traeModelo = tokens.some(t => /\d/.test(t) && /[a-z]/.test(t));
  if (!tokens.length || (!INTENCION_INSUMO.test(norm) && !traeModelo)) return null;
  // Solo nombre, marca y modelo: la descripción menciona cosas genéricas (computadora, internet) y da falsos positivos.
  const condiciones = tokens.map(() => '(i.nombre LIKE ? OR i.marca LIKE ? OR i.modelo LIKE ?)').join(' OR ');
  const params = tokens.flatMap(t => [`%${t}%`, `%${t}%`, `%${t}%`]);
  // Al empleado no se le recomienda un insumo agotado; el administrador sí lo ve (con existencias).
  const [filas] = await pool.query(
    `SELECT i.nombre, i.marca, i.modelo, i.stock, c.nombre_categoria AS categoria
       FROM insumo i JOIN categoria c ON c.id_categoria = i.id_categoria
      WHERE i.activo = 1 ${esAdmin ? '' : 'AND i.visible_publico = 1 AND i.stock > 0'} AND (${condiciones})
      LIMIT 300`,
    params
  );
  // Puntaje: cuántas palabras del problema aparecen en el insumo. Se quedan los mejores.
  // Coincidencia por palabra completa (no por subcadena) para no mezclar "mi" con "memoria".
  const palabrasDe = (f) => new Set(normalizar([f.nombre, f.marca, f.modelo].join(' ')).split(/[^a-z0-9]+/));
  const puntuadas = filas
    .map(f => {
      const palabras = palabrasDe(f);
      return { f, puntos: tokens.filter(t => palabras.has(t)).length };
    })
    .filter(x => x.puntos > 0);
  const mejor = Math.max(0, ...puntuadas.map(x => x.puntos));
  const elegidas = puntuadas.filter(x => x.puntos === mejor).slice(0, 6).map(x => x.f);
  if (!elegidas.length) {
    return { texto: `CATÁLOGO: ningún insumo registrado coincide con: ${tokens.join(', ')}.`, coincidencias: 0 };
  }
  // Si el problema tiene varias palabras clave y el mejor insumo no cubre todas, la coincidencia es parcial
  // (p. ej. "cable de red" solo coincide con "cable"): no es seguro recomendarlo.
  const parcial = tokens.length >= 2 && mejor < tokens.length;
  const lineas = elegidas.map(f =>
    `- ${f.nombre}${f.marca ? ` · marca: ${f.marca}` : ''}${f.modelo ? ` · modelo: ${f.modelo}` : ''} · ${f.categoria}${esAdmin ? ` · existencias: ${f.stock}` : ''}`);
  // Un modelo (con números, p. ej. L6171) debe aparecer en el insumo. Si no aparece,
  // las coincidencias son solo de marca o tipo y no sirven como respuesta segura.
  const modelos = tokens.filter(t => /\d/.test(t));
  const modeloRegistrado = modelos.length === 0 || elegidas.some(f => {
    const texto = normalizar([f.nombre, f.marca, f.modelo].join(' '));
    return modelos.some(m => texto.includes(m));
  });
  const encabezado = !modeloRegistrado
    ? `CATÁLOGO: el modelo ${modelos.join(', ')} NO aparece registrado. Estos insumos solo coinciden en marca o tipo (no es seguro que sirvan):`
    : parcial
      ? 'CATÁLOGO: ningún insumo cubre todo lo que pide el problema. Estos solo coinciden en parte (no es seguro que sirvan):'
      : 'CATÁLOGO (insumos que coinciden con el problema):';
  return {
    texto: `${encabezado}\n${lineas.join('\n')}`,
    coincidencias: elegidas.length,
  };
};

/**
 * Últimos tickets y solicitudes de la persona (solo los suyos). Sirve para responder
 * "¿en qué va mi ticket?" con datos reales en vez de pasos genéricos.
 */
export const misRegistros = async (idEmpleado) => {
  const id = Number(idEmpleado);
  if (!id) return '';
  const [tickets] = await pool.query(
    `SELECT folio_ticket AS folio, titulo, estatus, fecha_subido AS fecha
       FROM ticket WHERE id_empleado = ? ORDER BY fecha_subido DESC LIMIT 5`, [id]);
  const [solicitudes] = await pool.query(
    `SELECT folio_solicitud AS folio, estatus, prioridad, fecha
       FROM solicitud WHERE id_empleado = ? ORDER BY fecha DESC LIMIT 5`, [id]);
  const fecha = (d) => new Date(d).toLocaleDateString('es-MX', { day: '2-digit', month: 'short', year: 'numeric' });
  const lineas = [
    ...tickets.map(t => `- Ticket ${t.folio} · "${sanitizar(t.titulo)}" · estatus: ${t.estatus} · creado: ${fecha(t.fecha)}`),
    ...solicitudes.map(s => `- Solicitud de insumos ${s.folio} · estatus: ${s.estatus} · prioridad: ${s.prioridad} · creada: ${fecha(s.fecha)}`),
  ];
  return lineas.join('\n');
};

/** Llama a Gemini y devuelve el texto de la respuesta. */
const ESPERA_REINTENTO_MS = 2000;

export const llamarGemini = async (contenido, { sistema = instruccion, json = false } = {}) => {
  // Gemini a veces responde 429/503 por saturación: hasta 3 intentos, con espera creciente.
  for (let intento = 1; intento <= 3; intento++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODELO}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: sistema }] },
          contents: [{ role: 'user', parts: [{ text: contenido }] }],
          generationConfig: { temperature: 0.2, maxOutputTokens: 1200, ...(json ? { responseMimeType: 'application/json' } : {}) },
        }),
        signal: ctrl.signal,
      });
      const datos = await res.json().catch(() => ({}));
      if (res.status === 429 || res.status === 503) {
        if (intento < 3) { await new Promise(r => setTimeout(r, ESPERA_REINTENTO_MS * intento)); continue; }
        const e = new Error('El asistente está ocupado en este momento. Intenta de nuevo en un minuto.');
        e.codigo = 503;
        throw e;
      }
      if (!res.ok) throw new Error(datos?.error?.message || `Gemini respondió ${res.status}`);
      const texto = datos?.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('').trim();
      if (!texto) throw new Error('Gemini no devolvió texto');
      return texto;
    } catch (err) {
      if (err.name === 'AbortError') {
        const e = new Error('El asistente tardó demasiado en responder. Intenta de nuevo.');
        e.codigo = 504;
        throw e;
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }
};

const instruccionTicket = `Eres el asistente de Precision HelpDesk. Con el texto de una persona, propone un ticket de soporte.
Responde SOLO con un objeto JSON: {"titulo": "...", "prioridad": "Urgente|Alta|Media|Baja", "id_categoria": número o null}.
titulo: máximo 80 caracteres, en español, resume el problema. No inventes datos.
prioridad: Urgente = bloquea el trabajo por completo; Alta = afecta a varias personas; Media = molestia menor; Baja = puede esperar. Si la persona indica la prioridad, respétala.
id_categoria: solo un número de la lista CATEGORÍAS; null si ninguna encaja. Si hay EJEMPLOS de tickets anteriores, usa la categoría con la que el equipo registró problemas iguales.`;

/** Títulos de los tickets más recientes con su categoría: de ahí sale lo que el equipo ya clasificó. */
const historialDeTickets = async () => {
  const [filas] = await pool.query(
    `SELECT titulo, id_categoria FROM ticket ORDER BY fecha_subido DESC LIMIT 3000`);
  return filas;
};

/**
 * Tickets abiertos de la persona de las últimas 24 horas. Si la consulta falla, devuelve [] (no bloquea la creación).
 */
export const ticketsAbiertosDe = async (idEmpleado) => {
  try {
    const [filas] = await pool.query(
      `SELECT folio_ticket, titulo, id_categoria FROM ticket
        WHERE id_empleado = ? AND estatus = 'En proceso' AND fecha_subido >= NOW() - INTERVAL 1 DAY
        ORDER BY fecha_subido DESC LIMIT 20`, [idEmpleado]);
    return filas;
  } catch (err) {
    console.error('[asistente tickets abiertos]', err.message);
    return [];
  }
};

/**
 * Propone un ticket a partir de lo que describe la persona. No lo crea: la persona
 * revisa la propuesta y la confirma desde el chat, o el asistente lo crea si la categoría es clara.
 * La categoría sale de Gemini o, si no responde, del historial de tickets parecidos.
 */
export const borradorTicket = async (texto) => {
  const [categorias] = await pool.query(
    `SELECT id_categoria AS id, nombre_categoria AS nombre
       FROM categoria WHERE en_ticket = 1 ORDER BY nombre_categoria`);
  const nombreDe = new Map(categorias.map(c => [c.id, c.nombre]));
  const lista = categorias.map(c => `${c.id}: ${c.nombre}`).join('\n');
  // Historial: tickets con palabras parecidas. Sirve de ejemplo a Gemini y de respaldo si no responde.
  let historial = { id_categoria: null, ejemplos: [] };
  try {
    historial = categoriaDeHistorial(texto, await historialDeTickets());
  } catch (err) {
    console.error('[asistente historial]', err.message);
  }
  const ejemplos = historial.ejemplos.length
    ? `EJEMPLOS DE TICKETS ANTERIORES (título → categoría):\n${historial.ejemplos
        .map(e => `- "${sanitizar(e.titulo)}" → ${nombreDe.get(e.id_categoria) ?? 'sin categoría'}`).join('\n')}\n\n`
    : '';
  // Si Gemini no responde o no está configurado, no se falla. "ia" dice si la propuesta viene de Gemini.
  let raw = null;
  if (configurado()) {
    try {
      const crudo = await llamarGemini(`CATEGORÍAS:\n${lista}\n\n${ejemplos}TEXTO DE LA PERSONA:\n${sanitizar(texto)}`,
        { sistema: instruccionTicket, json: true });
      raw = leerJson(crudo);
    } catch (err) {
      console.error('[asistente ticket]', err.message);
    }
  }
  const borrador = normalizarBorrador(raw, { categorias, textoOriginal: texto });
  // Sin categoría de Gemini, la del historial (si gana claramente).
  if (!borrador.id_categoria && nombreDe.has(historial.id_categoria)) borrador.id_categoria = historial.id_categoria;
  return {
    borrador,
    categorias,
    ia: raw != null,
  };
};

/**
 * Responde qué insumos hay y cuál corresponde, leyendo el catálogo (sin Gemini).
 * Empleados: ven "disponible" o "agotado", sin cifras (el stock es dato interno).
 * Administradores: ven las existencias. Devuelve null si ningún insumo coincide.
 */
export const respuestaDeCatalogo = async (texto, esAdmin) => {
  const palabras = palabrasDeCatalogo(texto);
  if (!palabras.length) return null;
  const [insumos] = await pool.query(
    `SELECT i.id_insumo, i.nombre, i.marca, i.modelo, i.descripcion, i.stock
       FROM insumo i
      WHERE i.activo = 1 ${esAdmin ? '' : 'AND i.visible_publico = 1'}
        AND (${palabras.map(() => '(i.nombre LIKE ? OR i.marca LIKE ? OR i.modelo LIKE ? OR i.descripcion LIKE ?)').join(' OR ')})
      LIMIT 300`,
    palabras.flatMap(p => [`%${p}%`, `%${p}%`, `%${p}%`, `%${p}%`]));
  const puntuados = puntuarPorPalabras(palabras, insumos).filter(x => x.puntos > 0);
  const mejor = Math.max(0, ...puntuados.map(x => x.puntos));
  if (mejor === 0) return null;
  const top = puntuados
    .filter(x => x.puntos === mejor)
    .map(x => x.insumo)
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));

  const respuesta = (pasos) => ({
    pasos, generico: false, fuentes: [], manuales: [],
    usaInventario: false, usaCatalogo: true, usaRegistros: false, destino: 'insumo',
  });

  const disponibles = top.filter(i => i.stock > 0);
  if (!esAdmin && disponibles.length === 0) {
    const nombres = top.slice(0, 12).map(i => `- ${i.nombre}`).join('\n');
    return respuesta(`Esto está agotado por ahora:\n${nombres}\nNo se puede pedir hasta que haya existencias. Si lo necesitas con urgencia, crea un ticket para Soporte.`);
  }

  // Empleados: solo lo disponible. Administradores: todo, con existencias.
  const listar = esAdmin ? top : disponibles;
  const MAX = 12;
  const lineas = listar.slice(0, MAX).map(i => {
    const detalle = [i.marca, i.modelo ? `modelo ${i.modelo}` : ''].filter(Boolean).join(' · ');
    const estado = !esAdmin ? 'disponible'
      : i.stock > 0 ? `${i.stock} disponible${i.stock === 1 ? '' : 's'}` : 'agotado';
    return `- ${i.nombre}${detalle ? ` · ${detalle}` : ''} · ${estado}`;
  });
  if (listar.length > MAX) lineas.push(`- Y ${listar.length - MAX} más: busca el modelo en Gestión de Insumos.`);

  // Qué elegir: con modelo de impresora o de insumo se puede decidir; si no, se pide el modelo.
  const modelo = palabras.find(p => /[a-z]/.test(p) && /\d/.test(p));
  let consejo;
  if (modelo) {
    const porModelo = listar.filter(i => sinTildes(i.modelo).replace(/\s+/g, '').includes(modelo));
    const compatibles = listar.filter(i => sinTildes(i.descripcion).includes(modelo));
    if (porModelo.length) consejo = `El modelo ${modelo.toUpperCase()} corresponde a: ${porModelo.map(i => i.nombre).join('; ')}.`;
    else if (compatibles.length) consejo = `Para el modelo ${modelo.toUpperCase()} te corresponde: ${compatibles.map(i => i.nombre).join('; ')}.`;
    else consejo = `No tengo registrado qué insumo corresponde al modelo ${modelo.toUpperCase()}. Confirma con Soporte antes de pedirlo.`;
  } else if (listar.length > 1) {
    consejo = 'Para decirte cuál te corresponde, dime el modelo exacto de tu impresora (suele estar en una etiqueta de la impresora).';
  } else {
    consejo = 'Es el único disponible con ese nombre.';
  }
  return respuesta(`Opciones disponibles de ${palabras.join(' ')}:\n${lineas.join('\n')}\n${consejo}`);
};

/**
 * Propone una solicitud de insumo a partir del texto ("necesito 2 toner Xerox magenta").
 * Solo hay propuesta si coinciden entre 1 y 4 insumos visibles con existencias.
 * Las existencias no se envían al cliente: solo si la cantidad pedida excede lo disponible (ajustada).
 */
export const borradorSolicitud = async (texto, idEmpleado) => {
  const palabras = palabrasClave(texto);
  if (!palabras.length) return null;
  // Se buscan también los agotados: si la coincidencia exacta está agotada, no se propone otro
  // insumo parecido; el catálogo lo explica.
  const [insumos] = await pool.query(
    `SELECT i.id_insumo, i.nombre, i.marca, i.modelo, i.stock
       FROM insumo i
      WHERE i.activo = 1 AND i.visible_publico = 1
        AND (${palabras.map(() => '(i.nombre LIKE ? OR i.marca LIKE ? OR i.modelo LIKE ?)').join(' OR ')})
      LIMIT 300`,
    palabras.flatMap(p => [`%${p}%`, `%${p}%`, `%${p}%`]));
  const cubren = insumosQueCubren(palabras, insumos);
  if (cubren.length === 0 || cubren.length > 4) return null;
  if (cubren.some(i => i.stock <= 0)) return null;
  // Lo que esta persona y el resto del equipo ya pidieron: el insumo más pedido va primero (es el que
  // aparece seleccionado en la tarjeta). Si la persona ya pidió uno solo de las opciones, ese es el preferido.
  const ids = cubren.map(i => i.id_insumo);
  const [conteos] = await pool.query(
    `SELECT si.id_insumo, COUNT(*) AS total, SUM(s.id_empleado = ?) AS propias
       FROM solicitud_insumo si JOIN solicitud s ON s.id_solicitud = si.id_solicitud
      WHERE si.id_insumo IN (?) GROUP BY si.id_insumo`,
    [Number(idEmpleado) || 0, ids]);
  const historico = new Map(conteos.map(c => [c.id_insumo, { total: Number(c.total), propias: Number(c.propias) }]));
  const pedido = cantidadDeTexto(texto);
  const { ordenados, preferido } = ordenarOpciones(cubren, historico, pedido);
  return {
    id_empleado: idEmpleado,
    preferido,
    borrador: {
      prioridad: prioridadDeTexto(texto),
      observaciones_generales: sanitizar(texto).slice(0, 2000),
      cantidadPedida: pedido,
      insumos: ordenados.map(i => ({
        id_insumo: i.id_insumo,
        nombre: i.nombre,
        marca: i.marca ?? '',
        modelo: i.modelo ?? '',
        cantidad: pedido,
        ajustada: pedido > i.stock,
      })),
    },
  };
};

/**
 * Devuelve { pasos, fuentes, generico }.
 * `fuentes` son los documentos usados; `generico` indica que no hubo material.
 */
export const pasosParaProblema = async (problemaCrudo, idEmpleado, historial = [], { esAdmin = false } = {}) => {
  if (!configurado()) {
    const e = new Error('El asistente no está configurado (falta GEMINI_API_KEY).');
    e.codigo = 503;
    throw e;
  }
  if (!dentroDeLimite(idEmpleado)) {
    const e = new Error('Llegaste al límite de consultas por hora. Intenta más tarde.');
    e.codigo = 429;
    throw e;
  }
  const problema = sanitizar(problemaCrudo);
  const fuentes = await fuentesPara(problema);
  // De cada fuente se envía el pasaje donde aparecen las palabras del problema,
  // no el inicio del documento (portada e índice), que casi nunca responde.
  const terminosProblema = terminos(problema);
  const pasaje = (f) => {
    const texto = String(f.cuerpo || f.resumen || '');
    if (!f.cuerpo || !terminosProblema.length) return texto.slice(0, MAX_CARACTERES_FUENTE);
    return fragmento(texto, normalizarBusqueda(texto), terminosProblema, MAX_CARACTERES_FUENTE).texto;
  };
  const bloqueFuentes = fuentes.length
    ? fuentes.map((f, i) => `FUENTE ${i + 1} (${f.titulo}):\n${pasaje(f)}`).join('\n\n')
    : 'Sin fuentes: no hay artículos relacionados.';
  const previos = historialSeguro(historial);
  const bloqueHistorial = previos.length
    ? `CONVERSACIÓN PREVIA:\n${previos.map(t => `${t.rol === 'usuario' ? 'Usuario' : 'Asistente'}: ${t.texto}`).join('\n')}\n\n`
    : '';
  // El inventario (existencias) solo se envía a administración: el rol Usuario no ve stock.
  let bloqueInventario = '';
  if (esAdmin) {
    try {
      const inv = await inventarioParaAdmin();
      if (inv) bloqueInventario = `${inv}\n\n`;
    } catch (err) {
      console.error('[asistente] No se pudo leer el inventario:', err.message);
    }
  }
  let bloqueCatalogo = '';
  let usaCatalogo = false;
  try {
    const cat = await catalogoParaProblema(problema, esAdmin);
    if (cat) {
      bloqueCatalogo = `${cat.texto}\n\n`;
      usaCatalogo = cat.coincidencias > 0;
    }
  } catch (err) {
    console.error('[asistente] No se pudo leer el catálogo:', err.message);
  }
  // Consulta de estado: solo los registros propios, y solo si la persona la pide.
  let bloqueRegistros = '';
  let usaRegistros = false;
  if (!esAdmin && esPreguntaDeEstado(problema)) {
    try {
      const reg = await misRegistros(idEmpleado);
      bloqueRegistros = `MIS REGISTROS (datos reales de la persona):\n${reg || 'No tiene tickets ni solicitudes registrados.'}\n\n`;
      usaRegistros = true;
    } catch (err) {
      console.error('[asistente] No se pudieron leer los registros:', err.message);
    }
  }
  // Lista cerrada: el empleado solo recibe pasos que salen de un artículo o manual publicado (o de su catálogo
  // o registros). Si no hay nada que lo respalde, no se improvisa: se escala a Soporte con un reporte.
  if (!esAdmin && !fuentes.length && !usaCatalogo && !usaRegistros) {
    return {
      pasos: 'Este problema no está en los procedimientos aprobados, así que no te doy pasos que puedan empeorarlo. Repórtalo a Soporte: crea un reporte con cuándo pasó, qué estabas haciendo y el mensaje de error.',
      destino: 'ticket',
      generico: true,
      usaCatalogo: false,
      usaInventario: false,
      usaRegistros: false,
      fuentes: [],
      manuales: [],
    };
  }
  const crudo = await llamarGemini(`ROL: ${esAdmin ? 'administrador' : 'empleado'}\n\n${bloqueHistorial}${bloqueCatalogo}${bloqueInventario}${bloqueRegistros}PROBLEMA:\n${problema}\n\n${bloqueFuentes}`);
  const { texto: sinDestino, destino } = extraerDestino(crudo);
  const { pasos, usaFuentes } = interpretarRespuesta(sinDestino);
  const usadas = usaFuentes ? fuentes : [];
  const usaInventario = Boolean(bloqueInventario);
  return {
    pasos,
    destino,
    generico: usadas.length === 0 && !usaInventario && !usaCatalogo && !usaRegistros,
    usaCatalogo,
    usaInventario,
    usaRegistros,
    fuentes: usadas.map(f => ({ id: f.id, titulo: f.titulo, tipo: f.tipo })),
    // Manuales relacionados con el problema, aunque la respuesta no los haya usado.
    // Solo PDF: son los que se abren desde Manuales de Incidencias.
    manuales: fuentes.filter(f => f.tipo === 'pdf').map(f => ({ id: f.id, titulo: f.titulo, tipo: f.tipo })),
  };
};

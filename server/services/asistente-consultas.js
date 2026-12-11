/**
 * asistente-consultas.js — Consultas de solo lectura que Gemini puede pedir durante
 * una respuesta (function calling). Cada consulta se ejecuta en el servidor con la
 * identidad de la sesión (req.usuario). El modelo nunca elige ni envía un id de
 * empleado: el filtro de titularidad lo pone este módulo.
 *
 * Reglas de acceso (las mismas que las listas de la aplicación):
 *   · Tickets y solicitudes: administración ve todos; el resto, solo los suyos.
 *   · Insumos: el empleado ve los visibles al público y solo si están disponibles
 *     (sin cifra de existencias); administración ve las existencias.
 *   · Manuales y artículos: solo los publicados, para cualquier usuario.
 *
 * Minimización: cada resultado trae solo los campos que responden la pregunta.
 * No hay correos, nombres de personas, datos de sesión ni rutas de archivo. Los textos
 * libres pasan por sanitizar y se recortan. Cualquier texto que vuelva aquí es un dato,
 * no una instrucción: el asistente lo trata así en sus reglas.
 *
 * @module server/services/asistente-consultas
 * @exports HERRAMIENTAS, ejecutarHerramienta, validarTermino, escaparLike
 */
import pool from '../config/db.js';
import Conocimiento from './conocimiento.js';
import { buscar } from '../utils/busqueda-conocimiento.js';
import { sanitizar } from '../utils/asistente-texto.js';
import { STOCK_BAJO } from '../utils/stock.js';

const ESTATUS_TICKET = ['En proceso', 'Resuelto', 'No Resuelto', 'Cancelado'];
const ESTATUS_SOLICITUD = ['En proceso', 'Aceptado', 'Rechazado'];
const LIMITE_PREDETERMINADO = 5;
const LIMITE_MAXIMO = 10;
const PARTIDAS_MAXIMAS = 10;
const TEXTO_CORTO = 120;
const FRAGMENTO_MAXIMO = 400;
const FOLIO_EXACTO = /^[A-Z]{2,4}-\d{8}-\d{1,6}$/;
const ERROR_PARAMETROS = { error: 'Parámetros no válidos.' };

/**
 * Declaraciones de herramientas para Gemini (formato functionDeclarations).
 * Las descripciones dicen cuándo usarlas; el alcance real lo aplica el ejecutor.
 */
export const HERRAMIENTAS = [
  {
    name: 'consultar_tickets',
    description: 'Consulta tickets de soporte con su estatus, prioridad y fechas. Administración recibe los más recientes de todos; cualquier otro usuario, solo sus propios tickets. Úsala para preguntas sobre el estado de un ticket, un folio o el número de tickets abiertos.',
    parameters: {
      type: 'OBJECT',
      properties: {
        estatus: { type: 'STRING', enum: ESTATUS_TICKET, description: 'Filtra por estatus del ticket.' },
        folio: { type: 'STRING', description: 'Folio del ticket, con formato PREFIJO-AAAAMMDD-NNNN. Puede ir incompleto: si solo se conoce el número final, basta con él.' },
        limite: { type: 'INTEGER', description: 'Número de resultados, de 1 a 10. Predeterminado: 5.' },
      },
    },
  },
  {
    name: 'consultar_solicitudes',
    description: 'Consulta solicitudes de insumos con su estatus y sus partidas (insumo, cantidad pedida y cantidad aprobada). Administración recibe las más recientes de todos; cualquier otro usuario, solo las suyas. Úsala para preguntar en qué va una solicitud o qué se aprobó.',
    parameters: {
      type: 'OBJECT',
      properties: {
        estatus: { type: 'STRING', enum: ESTATUS_SOLICITUD, description: 'Filtra por estatus de la solicitud.' },
        folio: { type: 'STRING', description: 'Folio de la solicitud, con formato PREFIJO-AAAAMMDD-NNNN. Puede ir incompleto: si solo se conoce el número final, basta con él.' },
        limite: { type: 'INTEGER', description: 'Número de resultados, de 1 a 10. Predeterminado: 5.' },
      },
    },
  },
  {
    name: 'consultar_disponibilidad_insumos',
    description: 'Busca insumos del catálogo por nombre, marca o modelo. Para el empleado indica solo si está disponible; para administración incluye las existencias. Úsala para preguntar si hay un insumo o qué insumo corresponde a un equipo.',
    parameters: {
      type: 'OBJECT',
      properties: {
        termino: { type: 'STRING', description: 'Texto a buscar: nombre, marca o modelo del insumo. Entre 2 y 60 caracteres.' },
        limite: { type: 'INTEGER', description: 'Número de resultados, de 1 a 10. Predeterminado: 5.' },
      },
      required: ['termino'],
    },
  },
  {
    name: 'buscar_manuales',
    description: 'Busca en los manuales técnicos en PDF y en los artículos de la base de conocimiento publicados. Devuelve el fragmento donde aparece el término y, si es un PDF, la página. Úsala cuando la respuesta dependa de un procedimiento documentado.',
    parameters: {
      type: 'OBJECT',
      properties: {
        termino: { type: 'STRING', description: 'Palabras del tema a buscar. Entre 2 y 60 caracteres.' },
        limite: { type: 'INTEGER', description: 'Número de resultados, de 1 a 10. Predeterminado: 5.' },
      },
      required: ['termino'],
    },
  },
];

/** Escapa los comodines de LIKE para que el término se busque tal cual. */
export const escaparLike = (texto) => String(texto).replace(/[\\%_]/g, (c) => `\\${c}`);

/**
 * Valida el término que propone el modelo: letras, números, espacios, punto, guion y diagonal.
 * Devuelve el término limpio o null si no es válido.
 */
export const validarTermino = (valor) => {
  const t = String(valor ?? '').trim().replace(/\s+/g, ' ');
  if (t.length < 2 || t.length > 60) return null;
  if (!/^[\p{L}\p{N} ./-]+$/u.test(t)) return null;
  return t;
};

const opcional = (valor, lista) => valor === undefined || valor === null || valor === '' || lista.includes(valor);
/**
 * Condición SQL para un folio. El modelo a veces lo transcribe mal (omite la fecha o duplica un guion),
 * así que se acepta una forma parcial: la secuencia al final, y opcionalmente el prefijo y la fecha.
 * Siempre se busca dentro del alcance ya filtrado por titularidad. Devuelve null si no hay folio,
 * false si no tiene una forma reconocible, o { sql, params } con valores enlazados.
 */
export const condicionFolio = (valor, columna) => {
  if (valor === undefined || valor === null || valor === '') return null;
  const s = String(valor).trim().toUpperCase();
  if (FOLIO_EXACTO.test(s)) return { sql: `${columna} = ?`, params: [s] };
  if (s.length > 20 || !/^[A-Z0-9-]+$/.test(s)) return false;
  const seq = s.match(/(\d{1,6})$/)?.[1];
  if (!seq) return false;
  const partes = [`${columna} LIKE ?`];
  const params = [`%-${seq.padStart(4, '0')}`];
  const prefijo = s.match(/^[A-Z]{2,4}/)?.[0];
  if (prefijo) { partes.push(`${columna} LIKE ?`); params.push(`${prefijo}-%`); }
  const fecha = s.match(/\d{8}/)?.[0];
  if (fecha) { partes.push(`${columna} LIKE ?`); params.push(`%-${fecha}-%`); }
  return { sql: partes.join(' AND '), params };
};
const limiteDe = (valor) => {
  const n = Number.parseInt(valor, 10);
  if (!Number.isFinite(n)) return LIMITE_PREDETERMINADO;
  return Math.min(Math.max(n, 1), LIMITE_MAXIMO);
};
const textoCorto = (texto, max = TEXTO_CORTO) => sanitizar(texto).slice(0, max);

/** Fecha local en formato AAAA-MM-DD. Sin hora: la hora no aporta a la respuesta. */
const fechaCorta = (valor) => {
  if (!valor) return null;
  const f = new Date(valor);
  if (Number.isNaN(f.getTime())) return null;
  return `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, '0')}-${String(f.getDate()).padStart(2, '0')}`;
};

/** Tickets: solo los del empleado, salvo administración. Todos los valores van como parámetros. */
async function consultarTickets(a, { idEmpleado, esAdmin }) {
  const folio = condicionFolio(a.folio, 't.folio_ticket');
  if (!opcional(a.estatus, ESTATUS_TICKET) || folio === false) return ERROR_PARAMETROS;
  const condiciones = [];
  const params = [];
  if (!esAdmin) { condiciones.push('t.id_empleado = ?'); params.push(idEmpleado); }
  if (a.estatus) { condiciones.push('t.estatus = ?'); params.push(a.estatus); }
  if (folio) { condiciones.push(folio.sql); params.push(...folio.params); }
  params.push(limiteDe(a.limite));
  const donde = condiciones.length ? `WHERE ${condiciones.join(' AND ')}` : '';
  const [filas] = await pool.query(
    `SELECT t.folio_ticket, t.titulo, t.estatus, t.prioridad, c.nombre_categoria AS categoria,
            t.fecha_subido, t.fecha_resuelto, (t.id_tecnico IS NOT NULL) AS con_tecnico
       FROM ticket t JOIN categoria c ON c.id_categoria = t.id_categoria
       ${donde}
      ORDER BY t.fecha_subido DESC LIMIT ?`,
    params
  );
  return {
    tickets: filas.map(f => ({
      folio: f.folio_ticket,
      titulo: textoCorto(f.titulo),
      estatus: f.estatus,
      prioridad: f.prioridad,
      categoria: textoCorto(f.categoria, 60),
      fecha_registro: fechaCorta(f.fecha_subido),
      fecha_resuelto: fechaCorta(f.fecha_resuelto),
      con_tecnico_asignado: Boolean(f.con_tecnico),
    })),
  };
}

/** Partida en lenguaje llano: pendiente, aprobada (con cantidad) o no aprobada. */
const estadoPartida = (aprobada) => {
  if (aprobada === null || aprobada === undefined) return 'pendiente';
  return aprobada > 0 ? 'aprobada' : 'no aprobada';
};

/** Solicitudes con sus partidas: solo las del empleado, salvo administración. */
async function consultarSolicitudes(a, { idEmpleado, esAdmin }) {
  const folio = condicionFolio(a.folio, 's.folio_solicitud');
  if (!opcional(a.estatus, ESTATUS_SOLICITUD) || folio === false) return ERROR_PARAMETROS;
  const condiciones = [];
  const params = [];
  if (!esAdmin) { condiciones.push('s.id_empleado = ?'); params.push(idEmpleado); }
  if (a.estatus) { condiciones.push('s.estatus = ?'); params.push(a.estatus); }
  if (folio) { condiciones.push(folio.sql); params.push(...folio.params); }
  params.push(limiteDe(a.limite));
  const donde = condiciones.length ? `WHERE ${condiciones.join(' AND ')}` : '';
  const [solicitudes] = await pool.query(
    `SELECT s.id_solicitud, s.folio_solicitud, s.estatus, s.prioridad, s.fecha
       FROM solicitud s
       ${donde}
      ORDER BY s.fecha DESC LIMIT ?`,
    params
  );
  if (!solicitudes.length) return { solicitudes: [] };
  const [partidas] = await pool.query(
    `SELECT si.id_solicitud, i.nombre, si.cantidad, si.cantidad_aprobada
       FROM solicitud_insumo si JOIN insumo i ON i.id_insumo = si.id_insumo
      WHERE si.id_solicitud IN (?)
      ORDER BY si.id_solicitud, si.id_solicitud_insumo`,
    [solicitudes.map(s => s.id_solicitud)]
  );
  const porSolicitud = new Map();
  for (const p of partidas) {
    if (!porSolicitud.has(p.id_solicitud)) porSolicitud.set(p.id_solicitud, []);
    const lista = porSolicitud.get(p.id_solicitud);
    if (lista.length < PARTIDAS_MAXIMAS) {
      lista.push({
        insumo: textoCorto(p.nombre, 80),
        pedida: p.cantidad,
        aprobada: p.cantidad_aprobada ?? null,
        estado: estadoPartida(p.cantidad_aprobada),
      });
    }
  }
  return {
    solicitudes: solicitudes.map(s => ({
      folio: s.folio_solicitud,
      estatus: s.estatus,
      prioridad: s.prioridad,
      fecha_registro: fechaCorta(s.fecha),
      partidas: porSolicitud.get(s.id_solicitud) ?? [],
    })),
  };
}

/**
 * Insumos por nombre, marca o modelo. Al empleado no se le muestra la cantidad:
 * solo si está disponible. Administración ve las existencias y el estado de stock.
 */
async function consultarDisponibilidad(a, { esAdmin }) {
  const termino = validarTermino(a.termino);
  if (!termino) return ERROR_PARAMETROS;
  const like = `%${escaparLike(termino)}%`;
  const soloPublico = esAdmin ? '' : 'AND i.visible_publico = 1';
  const [filas] = await pool.query(
    `SELECT i.nombre, i.marca, i.modelo, i.stock, c.nombre_categoria AS categoria
       FROM insumo i JOIN categoria c ON c.id_categoria = i.id_categoria
      WHERE i.activo = 1 ${soloPublico}
        AND (i.nombre LIKE ? OR i.marca LIKE ? OR i.modelo LIKE ?)
      ORDER BY i.nombre LIMIT ?`,
    [like, like, like, limiteDe(a.limite)]
  );
  return {
    insumos: filas.map(f => {
      const base = {
        nombre: textoCorto(f.nombre, 80),
        marca: textoCorto(f.marca, 60) || null,
        modelo: textoCorto(f.modelo, 60) || null,
        categoria: textoCorto(f.categoria, 60),
      };
      if (!esAdmin) return { ...base, disponible: f.stock > 0 };
      const estado = f.stock === 0 ? 'Sin stock' : f.stock <= STOCK_BAJO ? 'Stock bajo' : 'Disponible';
      return { ...base, existencias: f.stock, estado };
    }),
  };
}

/** Manuales PDF y artículos publicados que contienen el término, con el fragmento donde aparece. */
async function buscarManuales(a) {
  const termino = validarTermino(a.termino);
  if (!termino) return ERROR_PARAMETROS;
  const documentos = (await Conocimiento.indice()).filter(d => d.publicado !== false);
  const resultados = buscar(documentos, termino, { limite: limiteDe(a.limite) });
  return {
    resultados: resultados.map(r => ({
      id: r.id,
      titulo: textoCorto(r.titulo, 120),
      tipo: r.tipo === 'pdf' ? 'manual' : 'articulo',
      pagina: r.pagina ?? null,
      fragmento: textoCorto(r.fragmento, FRAGMENTO_MAXIMO),
    })),
  };
}

const MANEJADORES = {
  consultar_tickets: consultarTickets,
  consultar_solicitudes: consultarSolicitudes,
  consultar_disponibilidad_insumos: consultarDisponibilidad,
  buscar_manuales: buscarManuales,
};

/**
 * Ejecuta una herramienta pedida por el modelo. `ctx` viene de la sesión:
 * { idEmpleado, esAdmin }. Los errores se devuelven como { error } para que el modelo
 * lo diga con sus palabras; el detalle técnico solo va al registro del servidor.
 */
export async function ejecutarHerramienta(nombre, args, ctx) {
  if (typeof nombre !== 'string' || !Object.hasOwn(MANEJADORES, nombre)) return { error: 'Herramienta no disponible.' };
  if (!Number.isInteger(ctx?.idEmpleado) || ctx.idEmpleado <= 0) return { error: 'Sesión no válida.' };
  const a = args && typeof args === 'object' && !Array.isArray(args) ? args : {};
  try {
    return await MANEJADORES[nombre](a, { idEmpleado: ctx.idEmpleado, esAdmin: ctx.esAdmin === true });
  } catch (err) {
    console.error('[asistente consulta]', nombre, err.code ?? 'error');
    return { error: 'No se pudo consultar en este momento.' };
  }
}

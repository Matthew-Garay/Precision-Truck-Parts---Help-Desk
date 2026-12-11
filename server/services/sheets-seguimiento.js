/**
 * sheets-seguimiento.js — Tickets y solicitudes de insumo en Zoho Sheets.
 *
 * Cada pestaña es un registro de cambios: una fila por ticket (o solicitud) cada
 * vez que cambia su estatus, técnico, prioridad o calificación. La fila más
 * reciente de cada folio es su estado actual. Como la API no permite actualizar
 * filas, un cambio nunca corrige una fila anterior; siempre agrega una nueva.
 *
 * Los cambios que ocurran entre dos sincronizaciones se registran como uno solo
 * (con el estado al momento de la sincronización).
 *
 * @module server/services/sheets-seguimiento
 * @exports ENCABEZADOS_TICKETS, ENCABEZADOS_SOLICITUDES, aFilaTicket, aFilaSolicitud,
 *          filasNuevas, sincronizarSeguimiento
 */
import pool from '../config/db.js';
import {
  tokenDeAcceso, leerFilas, agregarFilas, comprobarEncabezados, fechaHora,
} from './zoho-sheets.js';

export const HOJA_TICKETS = 'Tickets';
export const ENCABEZADOS_TICKETS = [
  'Folio', 'Fecha', 'Título', 'Categoría', 'Prioridad', 'Estatus',
  'Solicitante', 'Técnico', 'Fecha resuelto', 'Calificación',
];
const CAMPOS_FIRMA_TICKETS = ['Estatus', 'Técnico', 'Prioridad', 'Calificación'];

export const HOJA_SOLICITUDES = 'Solicitudes de insumos';
export const ENCABEZADOS_SOLICITUDES = [
  'Folio', 'Fecha', 'Solicitante', 'Prioridad', 'Estatus',
  'Sucursal origen', 'Sucursal destino', 'Insumos', 'Fecha atención',
];
const CAMPOS_FIRMA_SOLICITUDES = ['Estatus', 'Prioridad', 'Sucursal origen', 'Sucursal destino'];

const texto = (v) => (v == null ? '' : String(v).trim());

/** Fila de un ticket con los nombres de la pestaña. Función pura. */
export function aFilaTicket(t) {
  return {
    'Folio': t.folio_ticket,
    'Fecha': fechaHora(t.fecha_subido),
    'Título': texto(t.titulo),
    'Categoría': texto(t.categoria),
    'Prioridad': texto(t.prioridad),
    'Estatus': texto(t.estatus),
    'Solicitante': texto(t.solicitante),
    'Técnico': texto(t.tecnico),
    'Fecha resuelto': t.fecha_resuelto ? fechaHora(t.fecha_resuelto) : '',
    'Calificación': t.calificacion == null ? '' : String(t.calificacion),
  };
}

/** Fila de una solicitud con los nombres de la pestaña. Función pura. */
export function aFilaSolicitud(s) {
  return {
    'Folio': s.folio_solicitud,
    'Fecha': fechaHora(s.fecha),
    'Solicitante': texto(s.solicitante),
    'Prioridad': texto(s.prioridad),
    'Estatus': texto(s.estatus),
    'Sucursal origen': texto(s.origen),
    'Sucursal destino': texto(s.destino),
    'Insumos': texto(s.insumos),
    'Fecha atención': s.fecha_atencion ? fechaHora(s.fecha_atencion) : '',
  };
}

/** Firma de una fila: los campos que, si cambian, justifican una fila nueva. */
const firmaDe = (campos) => (fila) => campos.map((c) => texto(fila[c])).join('|');

/**
 * Devuelve las filas de la base que hay que agregar: las de folios que no están
 * en la hoja, y las de folios cuya firma cambió desde su última fila.
 * `registros` son las filas leídas de la hoja; la última por fila (row_index) gana.
 * Función pura.
 */
export function filasNuevas(filasDB, registros, clave, firma) {
  const ultima = new Map();
  [...registros]
    .sort((a, b) => (a.row_index ?? 0) - (b.row_index ?? 0))
    .forEach((r) => ultima.set(texto(r[clave]), firma(r)));
  return filasDB.filter((f) => ultima.get(texto(f[clave])) !== firma(f));
}

export async function filasTickets() {
  const [filas] = await pool.query(
    `SELECT t.folio_ticket, t.fecha_subido, t.titulo, c.nombre_categoria AS categoria,
            t.prioridad, t.estatus,
            COALESCE(TRIM(CONCAT(e.nombre, ' ', e.ap_paterno, ' ', COALESCE(e.ap_materno, ''))), '') AS solicitante,
            COALESCE(TRIM(CONCAT(tc.nombre, ' ', tc.ap_paterno, ' ', COALESCE(tc.ap_materno, ''))), '') AS tecnico,
            t.fecha_resuelto, t.calificacion
       FROM ticket t
       JOIN categoria c ON c.id_categoria = t.id_categoria
       JOIN empleado e ON e.id_empleado = t.id_empleado
       LEFT JOIN empleado tc ON tc.id_empleado = t.id_tecnico
      ORDER BY t.fecha_subido DESC, t.id_ticket DESC`);
  return filas.map(aFilaTicket);
}

export async function filasSolicitudes() {
  const [filas] = await pool.query(
    `SELECT s.folio_solicitud, s.fecha, s.estatus, s.prioridad,
            COALESCE(TRIM(CONCAT(e.nombre, ' ', e.ap_paterno, ' ', COALESCE(e.ap_materno, ''))), '') AS solicitante,
            so.nombre_sucursal AS origen, sd.nombre_sucursal AS destino, s.fecha_atencion,
            (SELECT GROUP_CONCAT(CONCAT(i.nombre, ' x', si.cantidad) SEPARATOR '; ')
               FROM solicitud_insumo si JOIN insumo i ON i.id_insumo = si.id_insumo
              WHERE si.id_solicitud = s.id_solicitud) AS insumos
       FROM solicitud s
       JOIN empleado e ON e.id_empleado = s.id_empleado
       LEFT JOIN sucursal so ON so.id_sucursal = s.id_sucursal_origen
       LEFT JOIN sucursal sd ON sd.id_sucursal = s.id_sucursal_destino
      ORDER BY s.fecha DESC, s.id_solicitud DESC`);
  return filas.map(aFilaSolicitud);
}

async function sincronizarHoja(token, { hoja, encabezados, campos, filas }) {
  const registros = await leerFilas(token, hoja, encabezados.length);
  comprobarEncabezados(registros, encabezados, hoja);
  const nuevas = filasNuevas(filas, registros, 'Folio', firmaDe(campos));
  await agregarFilas(token, hoja, nuevas);
  return { agregadas: nuevas.length, total: filas.length };
}

async function hacerSincronizacion() {
  const token = await tokenDeAcceso();
  const resultado = {};
  try {
    resultado.tickets = await sincronizarHoja(token, {
      hoja: HOJA_TICKETS, encabezados: ENCABEZADOS_TICKETS,
      campos: CAMPOS_FIRMA_TICKETS, filas: await filasTickets(),
    });
  } catch (err) {
    resultado.tickets = { error: err.message };
  }
  try {
    resultado.solicitudes = await sincronizarHoja(token, {
      hoja: HOJA_SOLICITUDES, encabezados: ENCABEZADOS_SOLICITUDES,
      campos: CAMPOS_FIRMA_SOLICITUDES, filas: await filasSolicitudes(),
    });
  } catch (err) {
    resultado.solicitudes = { error: err.message };
  }
  return resultado;
}

let sincronizacionEnCurso = null;

/**
 * Sincroniza las pestañas de tickets y solicitudes. Un error en una no impide
 * la otra; el error queda en el resultado. Las llamadas se encadenan.
 */
export function sincronizarSeguimiento() {
  const siguiente = (sincronizacionEnCurso ?? Promise.resolve())
    .catch(() => {})
    .then(hacerSincronizacion);
  sincronizacionEnCurso = siguiente;
  return siguiente;
}

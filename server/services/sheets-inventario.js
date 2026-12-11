/**
 * sheets-inventario.js — Inventario de insumos y entradas en Zoho Sheets.
 *
 * - cargarInventario: escribe el catálogo en una hoja vacía (una sola vez).
 * - sincronizarEntradas: agrega a "Entradas de insumos" las entradas que faltan
 *   (por "ID movimiento"). Nunca borra ni corrige filas existentes.
 *
 * @module server/services/sheets-inventario
 * @exports ENCABEZADOS, aFila, filasInventario, cargarInventario,
 *          HOJA_ENTRADAS, ENCABEZADOS_ENTRADAS, aFilaEntrada, filasEntradas, sincronizarEntradas,
 *          HOJA_SALIDAS, ENCABEZADOS_SALIDAS, aFilaSalida, filasSalidas, sincronizarSalidas
 */
import pool from '../config/db.js';
import {
  tokenDeAcceso, llamarHoja, leerFilas, agregarFilas, actualizarFila, comprobarEncabezados, fechaHora,
} from './zoho-sheets.js';

const HOJA = 'Inventario de insumos';

// Nombres exactos de la fila 1 de la hoja.
export const ENCABEZADOS = [
  'ID', 'Categoria', 'Nombre', 'Marca', 'Modelo', 'N° Serie', 'Descripción',
  'Etiqueta', 'Existencias', 'Estado', 'Activo', 'Visible al público', 'Última actualización',
];

/** Convierte un insumo de la base en una fila con los nombres de la hoja. Función pura. */
export function aFila(i) {
  return {
    'ID': String(i.id_insumo),
    'Categoria': i.categoria ?? '',
    'Nombre': i.nombre ?? '',
    'Marca': i.marca ?? '',
    'Modelo': i.modelo ?? '',
    'N° Serie': i.num_serie ?? '',
    'Descripción': i.descripcion ?? '',
    'Etiqueta': '',
    'Existencias': String(i.stock ?? 0),
    'Estado': i.estado ?? '',
    'Activo': i.activo ? 'Sí' : 'No',
    'Visible al público': i.visible_publico ? 'Sí' : 'No',
    'Última actualización': fechaHora(i.updated_at),
  };
}

const SQL_INVENTARIO = `SELECT i.id_insumo, c.nombre_categoria AS categoria, i.nombre, i.marca, i.modelo,
            i.num_serie, i.descripcion, i.stock, i.estado, i.activo, i.visible_publico, i.updated_at
       FROM insumo i JOIN categoria c ON c.id_categoria = i.id_categoria`;

/** Lee todos los insumos con su categoría, ordenados por ID. */
export async function filasInventario() {
  const [filas] = await pool.query(`${SQL_INVENTARIO} ORDER BY i.id_insumo`);
  return filas.map(aFila);
}

// Columnas que no se reescriben desde el sistema: "ID" identifica la fila y "Etiqueta" la escribe alguien a mano en la hoja.
const COLUMNAS_SOLO_HOJA = ['ID', 'Etiqueta'];

/** Campos de la fila que se envían a Zoho al corregirla. Función pura. */
export function datosDeActualizacion(fila) {
  return Object.fromEntries(Object.entries(fila).filter(([k]) => !COLUMNAS_SOLO_HOJA.includes(k)));
}

async function hacerActualizacionInsumo(id) {
  const [filas] = await pool.query(`${SQL_INVENTARIO} WHERE i.id_insumo = ?`, [id]);
  if (!filas.length) return { actualizadas: 0, agregadas: 0 };
  const fila = aFila(filas[0]);
  const token = await tokenDeAcceso();
  const actualizadas = await actualizarFila(token, HOJA, { columna: 'ID', valor: fila.ID, datos: datosDeActualizacion(fila) });
  // Si el insumo no estaba en la hoja (se creó después de la carga inicial), se agrega su fila.
  if (actualizadas === 0) {
    await agregarFilas(token, HOJA, [fila]);
    return { actualizadas: 0, agregadas: 1 };
  }
  return { actualizadas, agregadas: 0 };
}

let actualizacionEnCurso = null;

/**
 * Refleja en la pestaña de inventario los datos actuales de un insumo (nombre, marca, existencias, etc.).
 * Las llamadas se encadenan para que dos cambios seguidos no dupliquen la fila.
 */
export function actualizarInsumoEnHoja(id) {
  const siguiente = (actualizacionEnCurso ?? Promise.resolve())
    .catch(() => {})
    .then(() => hacerActualizacionInsumo(id));
  actualizacionEnCurso = siguiente;
  return siguiente;
}

/**
 * Carga el inventario en la hoja. Con `prueba: true` solo cuenta y muestra
 * la primera fila; no escribe nada.
 */
export async function cargarInventario({ prueba = true } = {}) {
  const filas = await filasInventario();
  if (prueba) return { prueba: true, total: filas.length, primera: filas[0] ?? null };

  const token = await tokenDeAcceso();
  const actuales = await leerFilas(token, HOJA, ENCABEZADOS.length);
  if (actuales.length > 0) {
    throw new Error('La hoja ya tiene filas. Esta carga solo funciona en una hoja vacía para no duplicar datos.');
  }
  const cargados = await agregarFilas(token, HOJA, filas);
  return { prueba: false, cargados };
}

// ── Pestaña de entradas de insumos ─────────────────────────────────────────

export const HOJA_ENTRADAS = 'Entradas de insumos';

// Nombres exactos de la fila 1 de la pestaña de entradas.
export const ENCABEZADOS_ENTRADAS = [
  'ID movimiento', 'Fecha', 'Insumo', 'Cantidad',
  'Stock anterior', 'Stock nuevo', 'Motivo', 'Registró',
];

/** Convierte un movimiento de entrada en una fila con los nombres de la pestaña. Función pura. */
export function aFilaEntrada(m) {
  return {
    'ID movimiento': String(m.id_movimiento),
    'Fecha': fechaHora(m.fecha),
    'Insumo': m.nombre ?? '',
    'Cantidad': String(m.cantidad ?? 0),
    'Stock anterior': String(m.stock_anterior ?? 0),
    'Stock nuevo': String(m.stock_nuevo ?? 0),
    'Motivo': m.motivo ?? '',
    'Registró': m.registro ?? '',
  };
}

/** Lee todas las entradas de inventario, de la más reciente a la más antigua. */
export async function filasEntradas() {
  const [filas] = await pool.query(
    `SELECT m.id_movimiento, m.fecha, m.id_insumo, i.nombre, m.cantidad,
            m.stock_anterior, m.stock_nuevo, m.motivo,
            TRIM(CONCAT(e.nombre, ' ', e.ap_paterno, ' ', COALESCE(e.ap_materno, ''))) AS registro
       FROM movimiento_inventario m
       JOIN insumo i ON i.id_insumo = m.id_insumo
       LEFT JOIN empleado e ON e.id_empleado = m.id_empleado
      WHERE m.tipo = 'Entrada'
      ORDER BY m.id_movimiento DESC`);
  return filas.map(aFilaEntrada);
}

async function hacerSincronizacionEntradas() {
  const filas = await filasEntradas();
  const token = await tokenDeAcceso();
  const registros = await leerFilas(token, HOJA_ENTRADAS, ENCABEZADOS_ENTRADAS.length);
  comprobarEncabezados(registros, ENCABEZADOS_ENTRADAS, HOJA_ENTRADAS);

  const existentes = new Set(registros.map((r) => String(r['ID movimiento'])));
  const nuevas = filas.filter((f) => !existentes.has(f['ID movimiento']));
  await agregarFilas(token, HOJA_ENTRADAS, nuevas);
  return { agregadas: nuevas.length, total: filas.length };
}

let sincronizacionEnCurso = null;

/**
 * Agrega a la pestaña de entradas los movimientos que todavía no estén.
 * Las llamadas se encadenan para que dos entradas seguidas no dupliquen filas.
 */
export function sincronizarEntradas() {
  const siguiente = (sincronizacionEnCurso ?? Promise.resolve())
    .catch(() => {})
    .then(hacerSincronizacionEntradas);
  sincronizacionEnCurso = siguiente;
  return siguiente;
}

// ── Pestaña de salidas de insumos ──────────────────────────────────────────

export const HOJA_SALIDAS = 'Salidas de insumos';

// Nombres exactos de la fila 1 de la pestaña de salidas. "Documento" es el folio de la salida (SAL-) o de la solicitud (SOL-).
export const ENCABEZADOS_SALIDAS = [
  'ID movimiento', 'Fecha', 'Documento', 'Insumo', 'Cantidad',
  'Stock anterior', 'Stock nuevo', 'Solicitante', 'Sucursal destino', 'Motivo', 'Registró',
];

/** Convierte un movimiento de salida en una fila con los nombres de la pestaña. Función pura. */
export function aFilaSalida(m) {
  return {
    'ID movimiento': String(m.id_movimiento),
    'Fecha': fechaHora(m.fecha),
    'Documento': m.documento ?? '',
    'Insumo': m.nombre ?? '',
    'Cantidad': String(m.cantidad ?? 0),
    'Stock anterior': String(m.stock_anterior ?? 0),
    'Stock nuevo': String(m.stock_nuevo ?? 0),
    'Solicitante': m.solicitante ?? '',
    'Sucursal destino': m.sucursal_destino ?? '',
    'Motivo': m.motivo ?? '',
    'Registró': m.registro ?? '',
  };
}

/** Lee todas las salidas de inventario (internas y por solicitud), de la más reciente a la más antigua. */
export async function filasSalidas() {
  const [filas] = await pool.query(
    `SELECT m.id_movimiento, m.fecha, m.cantidad, m.stock_anterior, m.stock_nuevo, m.motivo,
            i.nombre,
            COALESCE(s.folio_salida, sol.folio_solicitud, '') AS documento,
            TRIM(CONCAT(pe.nombre, ' ', pe.ap_paterno, ' ', COALESCE(pe.ap_materno, ''))) AS solicitante,
            su.nombre_sucursal AS sucursal_destino,
            TRIM(CONCAT(re.nombre, ' ', re.ap_paterno, ' ', COALESCE(re.ap_materno, ''))) AS registro
       FROM movimiento_inventario m
       JOIN insumo i ON i.id_insumo = m.id_insumo
       LEFT JOIN salida_interna s ON s.id_salida = m.id_salida
       LEFT JOIN solicitud sol ON sol.id_solicitud = m.id_solicitud
       LEFT JOIN empleado pe ON pe.id_empleado = COALESCE(s.id_solicitante, sol.id_empleado)
       LEFT JOIN sucursal su ON su.id_sucursal = COALESCE(s.id_sucursal_destino, sol.id_sucursal_destino)
       LEFT JOIN empleado re ON re.id_empleado = m.id_empleado
      WHERE m.tipo = 'Salida'
      ORDER BY m.id_movimiento DESC`);
  return filas.map(aFilaSalida);
}

async function hacerSincronizacionSalidas() {
  const filas = await filasSalidas();
  const token = await tokenDeAcceso();
  const registros = await leerFilas(token, HOJA_SALIDAS, ENCABEZADOS_SALIDAS.length);
  comprobarEncabezados(registros, ENCABEZADOS_SALIDAS, HOJA_SALIDAS);

  const existentes = new Set(registros.map((r) => String(r['ID movimiento'])));
  const nuevas = filas.filter((f) => !existentes.has(f['ID movimiento']));
  await agregarFilas(token, HOJA_SALIDAS, nuevas);
  return { agregadas: nuevas.length, total: filas.length };
}

let sincronizacionSalidasEnCurso = null;

/** Agrega a la pestaña de salidas los movimientos que todavía no estén. Las llamadas se encadenan. */
export function sincronizarSalidas() {
  const siguiente = (sincronizacionSalidasEnCurso ?? Promise.resolve())
    .catch(() => {})
    .then(hacerSincronizacionSalidas);
  sincronizacionSalidasEnCurso = siguiente;
  return siguiente;
}

/**
 * Refleja en Zoho los insumos cuyas existencias o datos cambiaron, y copia los movimientos nuevos si se piden.
 * Corre en segundo plano: los errores solo se registran y no afectan la operación del sistema.
 * No hace nada en pruebas o si no hay credenciales de Zoho.
 */
export function refrescarEnHojas({ insumos = [], entradas = false, salidas = false } = {}) {
  if (process.env.NODE_ENV === 'test' || !process.env.ZOHO_SHEETS_REFRESH_TOKEN) return;
  const registrar = (etiqueta) => (e) => console.error(`[sheets] ${etiqueta}:`, e.message);
  for (const id of new Set(insumos.filter(Boolean))) actualizarInsumoEnHoja(id).catch(registrar('inventario'));
  if (entradas) sincronizarEntradas().catch(registrar('entradas'));
  if (salidas) sincronizarSalidas().catch(registrar('salidas'));
}

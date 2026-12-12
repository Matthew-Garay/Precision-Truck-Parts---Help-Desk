/**
 * sheets-inventario.js — Pestañas de insumos en Zoho Sheets.
 *
 * - Inventario de insumos: una fila por insumo, corregida por ID cuando cambia.
 * - Entradas, Ajustes y Salidas de insumos: una fila por movimiento. Solo se agregan
 *   las que faltan (por "ID movimiento"); una fila escrita nunca se corrige.
 * - Cuadre de insumos: una fila por insumo con entradas, salidas y ajustes netos.
 *   Cuadra cuando el stock es igual a entradas − salidas + ajustes netos (los ajustes
 *   netos ya llevan signo negativo). Se corrige por ID cuando el stock cambia y se
 *   agregan los insumos que falten en la pestaña.
 *
 * @module server/services/sheets-inventario
 * @exports ENCABEZADOS, aFila, filasInventario, cargarInventario, actualizarInsumoEnHoja,
 *          HOJA_ENTRADAS, ENCABEZADOS_ENTRADAS, aFilaEntrada, filasEntradas, sincronizarEntradas,
 *          HOJA_AJUSTES, ENCABEZADOS_AJUSTES, aFilaAjuste, filasAjustes, sincronizarAjustes,
 *          HOJA_SALIDAS, ENCABEZADOS_SALIDAS, aFilaSalida, filasSalidas, sincronizarSalidas,
 *          HOJA_CUADRE, ENCABEZADOS_CUADRE, aFilaCuadre, filasCuadre, actualizarCuadreEnHoja, sincronizarCuadre,
 *          refrescarEnHojas, formulaFoto, completarFotos
 */
import pool from '../config/db.js';
import {
  tokenDeAcceso, leerFilas, agregarFilas, actualizarFila, comprobarEncabezados, fechaHora,
} from './zoho-sheets.js';

// ── Foto del insumo dentro de la celda ─────────────────────────────────────

/** URL pública de la app, sin barra final. Vacía si no está configurada. */
const baseDeLaApp = () => String(process.env.APP_URL ?? '').replace(/\/+$/, '');

/**
 * Fórmula de la columna "Foto". Apunta al endpoint por ID del insumo (no al archivo), así que
 * al reemplazar la foto la celda sigue viendo la imagen vigente. Vacía si no hay foto o no hay URL pública.
 */
export function formulaFoto(idInsumo, tieneFoto, base = baseDeLaApp()) {
  if (!tieneFoto || !base) return '';
  return `=IMAGE("${base}/api/insumos/${Number(idInsumo)}/imagen")`;
}

/**
 * Ejecuta las tareas de una misma pestaña una tras otra. Así dos cambios seguidos
 * no duplican filas ni se pisan entre sí. Un error no detiene la cadena.
 */
const cadenas = new Map();
function encadenar(clave, tarea) {
  const siguiente = (cadenas.get(clave) ?? Promise.resolve()).catch(() => {}).then(tarea);
  cadenas.set(clave, siguiente);
  return siguiente;
}

/** Corrige por ID la fila de un registro; si no existe en la pestaña, la agrega. */
async function corregirPorId(token, hoja, fila, datos) {
  const actualizadas = await actualizarFila(token, hoja, { columna: 'ID', valor: fila.ID, datos });
  if (actualizadas === 0) {
    await agregarFilas(token, hoja, [fila]);
    return { actualizadas: 0, agregadas: 1 };
  }
  return { actualizadas, agregadas: 0 };
}

// Columnas que no se reescriben desde el sistema: "ID" identifica la fila y "Etiqueta" la escribe alguien a mano en la hoja.
const COLUMNAS_SOLO_HOJA = ['ID', 'Etiqueta'];

/** Campos de la fila que se envían a Zoho al corregirla. Función pura. */
export function datosDeActualizacion(fila) {
  return Object.fromEntries(Object.entries(fila).filter(([k]) => !COLUMNAS_SOLO_HOJA.includes(k)));
}

// ── Pestaña de inventario ──────────────────────────────────────────────────

export const HOJA = 'Inventario de insumos';

// Nombres exactos de la fila 1 de la hoja.
export const ENCABEZADOS = [
  'ID', 'Categoria', 'Nombre', 'Marca', 'Modelo', 'N° Serie', 'Descripción',
  'Etiqueta', 'Existencias', 'Estado', 'Activo', 'Visible al público', 'Última actualización', 'Foto',
];

/** Convierte un insumo de la base en una fila con los nombres de la hoja. Función pura. */
export function aFila(i, base = baseDeLaApp()) {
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
    'Foto': formulaFoto(i.id_insumo, Boolean(i.imagen_url), base),
  };
}

const SQL_INVENTARIO = `SELECT i.id_insumo, c.nombre_categoria AS categoria, i.nombre, i.marca, i.modelo,
            i.num_serie, i.descripcion, i.stock, i.estado, i.activo, i.visible_publico, i.updated_at, i.imagen_url
       FROM insumo i JOIN categoria c ON c.id_categoria = i.id_categoria`;

/** Lee todos los insumos con su categoría, ordenados por ID. */
export async function filasInventario() {
  const [filas] = await pool.query(`${SQL_INVENTARIO} ORDER BY i.id_insumo`);
  return filas.map((f) => aFila(f));
}

async function hacerActualizacionInsumo(id) {
  const [filas] = await pool.query(`${SQL_INVENTARIO} WHERE i.id_insumo = ?`, [id]);
  if (!filas.length) return { actualizadas: 0, agregadas: 0 };
  const fila = aFila(filas[0]);
  const token = await tokenDeAcceso();
  return corregirPorId(token, HOJA, fila, datosDeActualizacion(fila));
}

/**
 * Refleja en la pestaña de inventario los datos actuales de un insumo (nombre, marca, existencias, etc.).
 * Si el insumo no estaba en la hoja (se creó después de la carga inicial), se agrega su fila.
 */
export function actualizarInsumoEnHoja(id) {
  return encadenar('inventario', () => hacerActualizacionInsumo(id));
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
  // Zoho descarta en silencio las columnas cuyo encabezado no coincide: se revisa lo que quedó escrito.
  comprobarEncabezados(await leerFilas(token, HOJA, ENCABEZADOS.length), ENCABEZADOS, HOJA);
  return { prueba: false, cargados };
}

// ── Movimientos: entradas, ajustes y salidas (solo se agregan) ─────────────

/** Agrega a una pestaña de movimientos los que todavía no estén, comparando por "ID movimiento". */
async function hacerSincronizacionMovimientos({ hoja, encabezados, filas }) {
  const token = await tokenDeAcceso();
  const registros = await leerFilas(token, hoja, encabezados.length);
  comprobarEncabezados(registros, encabezados, hoja);

  const existentes = new Set(registros.map((r) => String(r['ID movimiento'])));
  const nuevas = filas.filter((f) => !existentes.has(f['ID movimiento']));
  await agregarFilas(token, hoja, nuevas);
  return { agregadas: nuevas.length, total: filas.length };
}

// ── Pestaña de entradas de insumos ─────────────────────────────────────────

export const HOJA_ENTRADAS = 'Entradas de insumos';

// Nombres exactos de la fila 1 de la pestaña de entradas.
export const ENCABEZADOS_ENTRADAS = [
  'ID movimiento', 'Fecha', 'Insumo', 'Cantidad',
  'Stock anterior', 'Stock nuevo', 'Motivo', 'Registró', 'Foto',
];

/** Convierte un movimiento de entrada o de ajuste en una fila. Función pura. */
export function aFilaEntrada(m, base = baseDeLaApp()) {
  return {
    'ID movimiento': String(m.id_movimiento),
    'Fecha': fechaHora(m.fecha),
    'Insumo': m.nombre ?? '',
    'Cantidad': String(m.cantidad ?? 0),
    'Stock anterior': String(m.stock_anterior ?? 0),
    'Stock nuevo': String(m.stock_nuevo ?? 0),
    'Motivo': m.motivo ?? '',
    'Registró': m.registro ?? '',
    'Foto': formulaFoto(m.id_insumo, Boolean(m.imagen_url), base),
  };
}

/** Movimientos de un tipo ('Entrada' o 'Ajuste'), de la más reciente a la más antigua. */
async function filasMovimientosDe(tipo) {
  const [filas] = await pool.query(
    `SELECT m.id_movimiento, m.fecha, m.id_insumo, i.nombre, i.imagen_url, m.cantidad,
            m.stock_anterior, m.stock_nuevo, m.motivo,
            TRIM(CONCAT(e.nombre, ' ', e.ap_paterno, ' ', COALESCE(e.ap_materno, ''))) AS registro
       FROM movimiento_inventario m
       JOIN insumo i ON i.id_insumo = m.id_insumo
       LEFT JOIN empleado e ON e.id_empleado = m.id_empleado
      WHERE m.tipo = ?
      ORDER BY m.id_movimiento DESC`,
    [tipo]
  );
  return filas;
}

/** Lee todas las entradas de inventario, de la más reciente a la más antigua. */
export async function filasEntradas() {
  return (await filasMovimientosDe('Entrada')).map((m) => aFilaEntrada(m));
}

/** Agrega a la pestaña de entradas los movimientos que todavía no estén. Las llamadas se encadenan. */
export function sincronizarEntradas() {
  return encadenar('entradas', async () => hacerSincronizacionMovimientos({
    hoja: HOJA_ENTRADAS, encabezados: ENCABEZADOS_ENTRADAS, filas: await filasEntradas(),
  }));
}

// ── Pestaña de ajustes de insumos ──────────────────────────────────────────

export const HOJA_AJUSTES = 'Ajustes de insumos';

// Mismas columnas que entradas: en un ajuste, "Cantidad" es lo que se restó del stock.
export const ENCABEZADOS_AJUSTES = ENCABEZADOS_ENTRADAS;

/** Convierte un ajuste en una fila. Función pura. */
export const aFilaAjuste = aFilaEntrada;

/** Lee todos los ajustes de inventario, de la más reciente a la más antigua. */
export async function filasAjustes() {
  return (await filasMovimientosDe('Ajuste')).map((m) => aFilaAjuste(m));
}

/** Agrega a la pestaña de ajustes los que todavía no estén. Las llamadas se encadenan. */
export function sincronizarAjustes() {
  return encadenar('ajustes', async () => hacerSincronizacionMovimientos({
    hoja: HOJA_AJUSTES, encabezados: ENCABEZADOS_AJUSTES, filas: await filasAjustes(),
  }));
}

// ── Pestaña de salidas de insumos ──────────────────────────────────────────

export const HOJA_SALIDAS = 'Salidas de insumos';

// Nombres exactos de la fila 1 de la pestaña de salidas. "Documento" es el folio de la salida (SAL-) o de la solicitud (SOL-).
export const ENCABEZADOS_SALIDAS = [
  'ID movimiento', 'Fecha', 'Documento', 'Insumo', 'Cantidad',
  'Stock anterior', 'Stock nuevo', 'Solicitante', 'Sucursal destino', 'Motivo', 'Registró', 'Foto',
];

/** Convierte un movimiento de salida en una fila con los nombres de la pestaña. Función pura. */
export function aFilaSalida(m, base = baseDeLaApp()) {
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
    'Foto': formulaFoto(m.id_insumo, Boolean(m.imagen_url), base),
  };
}

/** Lee todas las salidas de inventario (internas y por solicitud), de la más reciente a la más antigua. */
export async function filasSalidas() {
  const [filas] = await pool.query(
    `SELECT m.id_movimiento, m.id_insumo, m.fecha, m.cantidad, m.stock_anterior, m.stock_nuevo, m.motivo,
            i.nombre, i.imagen_url,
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
  return filas.map((m) => aFilaSalida(m));
}

/** Agrega a la pestaña de salidas los movimientos que todavía no estén. Las llamadas se encadenan. */
export function sincronizarSalidas() {
  return encadenar('salidas', async () => hacerSincronizacionMovimientos({
    hoja: HOJA_SALIDAS, encabezados: ENCABEZADOS_SALIDAS, filas: await filasSalidas(),
  }));
}

// ── Pestaña de cuadre de insumos ───────────────────────────────────────────

export const HOJA_CUADRE = 'Cuadre de insumos';

// Nombres exactos de la fila 1 de la pestaña de cuadre.
export const ENCABEZADOS_CUADRE = [
  'ID', 'Insumo', 'Entradas', 'Salidas', 'Ajustes netos', 'Stock actual', 'Stock esperado', 'Cuadra', 'Foto',
];

/**
 * Convierte el resumen de un insumo en una fila de cuadre. El stock esperado es
 * entradas − salidas + ajustes netos; cuadra si coincide con el stock actual. Función pura.
 */
export function aFilaCuadre(r, base = baseDeLaApp()) {
  const entradas = Number(r.entradas) || 0;
  const salidas = Number(r.salidas) || 0;
  const ajustes = Number(r.ajustes) || 0;
  const stock = Number(r.stock) || 0;
  const esperado = entradas - salidas + ajustes;
  return {
    'ID': String(r.id_insumo),
    'Insumo': r.nombre ?? '',
    'Entradas': String(entradas),
    'Salidas': String(salidas),
    'Ajustes netos': String(ajustes),
    'Stock actual': String(stock),
    'Stock esperado': String(esperado),
    'Cuadra': esperado === stock ? 'Sí' : 'No',
    'Foto': formulaFoto(r.id_insumo, Boolean(r.imagen_url), base),
  };
}

const SQL_CUADRE = `SELECT i.id_insumo, i.nombre, i.stock, i.imagen_url,
            COALESCE(SUM(CASE WHEN m.tipo = 'Entrada' THEN m.cantidad ELSE 0 END), 0) AS entradas,
            COALESCE(SUM(CASE WHEN m.tipo = 'Salida' THEN m.cantidad ELSE 0 END), 0) AS salidas,
            COALESCE(SUM(CASE WHEN m.tipo = 'Ajuste' THEN -m.cantidad ELSE 0 END), 0) AS ajustes
       FROM insumo i
       LEFT JOIN movimiento_inventario m ON m.id_insumo = i.id_insumo`;

/** Cuadre de todos los insumos, o de uno si se pasa su ID. Ordenado por ID. */
export async function filasCuadre(idInsumo = null) {
  const donde = idInsumo ? 'WHERE i.id_insumo = ?' : '';
  const [filas] = await pool.query(
    `${SQL_CUADRE} ${donde} GROUP BY i.id_insumo, i.nombre, i.stock, i.imagen_url ORDER BY i.id_insumo`,
    idInsumo ? [idInsumo] : []
  );
  return filas.map((r) => aFilaCuadre(r));
}

async function hacerActualizacionCuadre(id) {
  const [fila] = await filasCuadre(id);
  if (!fila) return { actualizadas: 0, agregadas: 0 };
  const token = await tokenDeAcceso();
  return corregirPorId(token, HOJA_CUADRE, fila, datosDeActualizacion(fila));
}

/** Corrige la fila de cuadre de un insumo después de un movimiento o un cambio de stock. */
export function actualizarCuadreEnHoja(id) {
  return encadenar('cuadre', () => hacerActualizacionCuadre(id));
}

async function hacerSincronizacionCuadre() {
  const filas = await filasCuadre();
  const token = await tokenDeAcceso();
  const registros = await leerFilas(token, HOJA_CUADRE, ENCABEZADOS_CUADRE.length);
  comprobarEncabezados(registros, ENCABEZADOS_CUADRE, HOJA_CUADRE);

  const existentes = new Set(registros.map((r) => String(r['ID'])));
  const nuevas = filas.filter((f) => !existentes.has(f['ID']));
  await agregarFilas(token, HOJA_CUADRE, nuevas);
  return { agregadas: nuevas.length, total: filas.length };
}

/**
 * Agrega a la pestaña de cuadre los insumos que todavía no tienen fila. Sirve también como
 * carga inicial: en una pestaña vacía agrega todos. No corrige filas existentes.
 */
export function sincronizarCuadre() {
  return encadenar('cuadre', hacerSincronizacionCuadre);
}

/**
 * Pone la foto en las filas que ya existían: inventario y cuadre (por ID) y las de entradas, ajustes
 * y salidas (por "ID movimiento"). Es un proceso puntual: hace una llamada por fila, así que conviene
 * correrlo a mano y fuera de horas de captura. Devuelve cuántas filas se actualizaron por pestaña.
 * Requiere que la pestaña ya tenga el encabezado "Foto".
 */
export async function completarFotos() {
  const base = baseDeLaApp();
  if (!base) throw new Error('Falta la URL pública de la app para armar las fotos.');

  const [insumos] = await pool.query('SELECT id_insumo FROM insumo WHERE imagen_url IS NOT NULL ORDER BY id_insumo');
  for (const { id_insumo: id } of insumos) {
    await actualizarInsumoEnHoja(id);
    await actualizarCuadreEnHoja(id);
  }

  const token = await tokenDeAcceso();
  const resultado = { insumos: insumos.length, movimientos: {} };
  const destinos = [[HOJA_ENTRADAS, 'Entrada'], [HOJA_AJUSTES, 'Ajuste'], [HOJA_SALIDAS, 'Salida']];
  for (const [hoja, tipo] of destinos) {
    const [filas] = await pool.query(
      `SELECT m.id_movimiento, m.id_insumo, i.imagen_url
         FROM movimiento_inventario m JOIN insumo i ON i.id_insumo = m.id_insumo
        WHERE m.tipo = ? AND i.imagen_url IS NOT NULL`, [tipo]);
    let actualizadas = 0;
    for (const f of filas) {
      actualizadas += await actualizarFila(token, hoja, {
        columna: 'ID movimiento',
        valor: String(f.id_movimiento),
        datos: { Foto: formulaFoto(f.id_insumo, true, base) },
      });
    }
    resultado.movimientos[hoja] = actualizadas;
  }
  return resultado;
}

/**
 * Refleja en Zoho los cambios de insumos (inventario y cuadre) y copia los movimientos nuevos si se piden.
 * Corre en segundo plano: los errores solo se registran y no afectan la operación del sistema.
 * No hace nada en pruebas o si no hay credenciales de Zoho.
 */
export function refrescarEnHojas({ insumos = [], entradas = false, ajustes = false, salidas = false } = {}) {
  if (process.env.NODE_ENV === 'test' || !process.env.ZOHO_SHEETS_REFRESH_TOKEN) return;
  const registrar = (etiqueta) => (e) => console.error(`[sheets] ${etiqueta}:`, e.message);
  for (const id of new Set(insumos.filter(Boolean))) {
    actualizarInsumoEnHoja(id).catch(registrar('inventario'));
    actualizarCuadreEnHoja(id).catch(registrar('cuadre'));
  }
  if (entradas) sincronizarEntradas().catch(registrar('entradas'));
  if (ajustes) sincronizarAjustes().catch(registrar('ajustes'));
  if (salidas) sincronizarSalidas().catch(registrar('salidas'));
}

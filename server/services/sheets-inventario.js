/**
 * sheets-inventario.js — Carga el inventario de insumos en Zoho Sheets.
 *
 * Solo carga en una hoja vacía (fila 1 = encabezados). Para actualizar después
 * hace falta otra operación de la API; por ahora no se sobrescribe nada.
 *
 * Variables en server/.env: ZOHO_SHEETS_CLIENT_ID, ZOHO_SHEETS_CLIENT_SECRET,
 * ZOHO_SHEETS_REFRESH_TOKEN, ZOHO_SHEETS_DOC_ID.
 *
 * @module server/services/sheets-inventario
 * @exports ENCABEZADOS, aFila, filasInventario, cargarInventario
 */
import pool from '../config/db.js';

const HOJA = 'Inventario de insumos';
const API = 'https://sheet.zoho.com/api/v2';
const TOKEN_URL = 'https://accounts.zoho.com/oauth/v2/token';
const LOTE = 100;

// Nombres exactos de la fila 1 de la hoja.
export const ENCABEZADOS = [
  'ID', 'Categoria', 'Nombre', 'Marca', 'Modelo', 'N° Serie', 'Descripción',
  'Etiqueta', 'Existencias', 'Estado', 'Activo', 'Visible al público', 'Última actualización',
];

const fechaHora = (d) => {
  if (!d) return '';
  const f = new Date(d);
  const p = (n) => String(n).padStart(2, '0');
  return `${p(f.getDate())}/${p(f.getMonth() + 1)}/${f.getFullYear()} ${p(f.getHours())}:${p(f.getMinutes())}`;
};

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

/** Lee todos los insumos con su categoría, ordenados por ID. */
export async function filasInventario() {
  const [filas] = await pool.query(
    `SELECT i.id_insumo, c.nombre_categoria AS categoria, i.nombre, i.marca, i.modelo,
            i.num_serie, i.descripcion, i.stock, i.estado, i.activo, i.visible_publico, i.updated_at
       FROM insumo i JOIN categoria c ON c.id_categoria = i.id_categoria
      ORDER BY i.id_insumo`);
  return filas.map(aFila);
}

async function tokenDeAcceso() {
  const cuerpo = new URLSearchParams({
    grant_type: 'refresh_token',
    client_id: process.env.ZOHO_SHEETS_CLIENT_ID,
    client_secret: process.env.ZOHO_SHEETS_CLIENT_SECRET,
    refresh_token: process.env.ZOHO_SHEETS_REFRESH_TOKEN,
  });
  const r = await fetch(TOKEN_URL, { method: 'POST', body: cuerpo });
  const d = await r.json().catch(() => ({}));
  if (!d.access_token) throw new Error(`Zoho no dio token de acceso (${d.error || `HTTP ${r.status}`}).`);
  return d.access_token;
}

async function llamarHoja(token, metodo, extra = {}, hoja = HOJA) {
  const url = new URL(`${API}/${process.env.ZOHO_SHEETS_DOC_ID}`);
  url.searchParams.set('method', metodo);
  url.searchParams.set('worksheet_name', hoja);
  const cuerpo = new URLSearchParams(Object.entries(extra).map(([k, v]) => [k, String(v)]));
  const r = await fetch(url, {
    method: 'POST',
    headers: { Authorization: `Zoho-oauthtoken ${token}` },
    body: cuerpo,
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || d.status === 'failure') throw new Error(`Zoho (${metodo}): ${d.error_message || `HTTP ${r.status}`}`);
  return d;
}

/**
 * Carga el inventario en la hoja. Con `prueba: true` solo cuenta y muestra
 * la primera fila; no escribe nada.
 */
export async function cargarInventario({ prueba = true } = {}) {
  const filas = await filasInventario();
  if (prueba) return { prueba: true, total: filas.length, primera: filas[0] ?? null };

  const token = await tokenDeAcceso();
  const actuales = await llamarHoja(token, 'worksheet.records.fetch', { row_count: 1, column_count: ENCABEZADOS.length });
  if ((actuales.records || []).length > 0) {
    throw new Error('La hoja ya tiene filas. Esta carga solo funciona en una hoja vacía para no duplicar datos.');
  }

  let cargados = 0;
  for (let i = 0; i < filas.length; i += LOTE) {
    const lote = filas.slice(i, i + LOTE);
    await llamarHoja(token, 'worksheet.records.add', { json_data: JSON.stringify(lote) });
    cargados += lote.length;
  }
  return { prueba: false, cargados };
}

// ── Pestaña de entradas de insumos ─────────────────────────────────────────
// Solo agrega las entradas que aún no están en la hoja (por "ID movimiento").
// No modifica ni borra filas existentes: una entrada corregida después no se
// refleja aquí hasta que haya una operación de actualización.

export const HOJA_ENTRADAS = 'Entradas de insumos';
const LIMITE_LECTURA = 5000;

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
  const actuales = await llamarHoja(token, 'worksheet.records.fetch',
    { row_count: LIMITE_LECTURA, column_count: ENCABEZADOS_ENTRADAS.length }, HOJA_ENTRADAS);
  const registros = actuales.records || [];
  if (registros.length >= LIMITE_LECTURA)
    throw new Error('La pestaña de entradas tiene más filas de las que se pueden leer de una vez.');
  if (registros.length > 0) {
    // Zoho descarta en silencio los valores de columnas cuyo encabezado no coincide.
    const faltan = ENCABEZADOS_ENTRADAS.filter((h) => !(h in registros[0]));
    if (faltan.length)
      throw new Error(`Encabezados que no coinciden en la pestaña de entradas: ${faltan.join(', ')}. Revisa la fila 1 (sin espacios al inicio ni al final).`);
  }

  const existentes = new Set(registros.map((r) => String(r['ID movimiento'])));
  const nuevas = filas.filter((f) => !existentes.has(f['ID movimiento']));
  for (let i = 0; i < nuevas.length; i += LOTE) {
    const lote = nuevas.slice(i, i + LOTE);
    await llamarHoja(token, 'worksheet.records.add', { json_data: JSON.stringify(lote) }, HOJA_ENTRADAS);
  }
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

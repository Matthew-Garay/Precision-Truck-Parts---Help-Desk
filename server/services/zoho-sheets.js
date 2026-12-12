/**
 * zoho-sheets.js — Cliente mínimo de la API de Zoho Sheets para escribir y leer
 * las pestañas del documento de inventario.
 *
 * Variables en server/.env: ZOHO_SHEETS_CLIENT_ID, ZOHO_SHEETS_CLIENT_SECRET,
 * ZOHO_SHEETS_REFRESH_TOKEN, ZOHO_SHEETS_DOC_ID.
 *
 * Las pestañas de movimientos (entradas y salidas) solo reciben filas nuevas. La
 * pestaña de inventario sí se corrige por ID con actualizarFila (endpoint /updaterecords).
 *
 * @module server/services/zoho-sheets
 * @exports hayCredenciales, tokenDeAcceso, llamarHoja, leerFilas, agregarFilas, actualizarFila, comprobarEncabezados, fechaHora
 */
const API = 'https://sheet.zoho.com/api/v2';
const TOKEN_URL = 'https://accounts.zoho.com/oauth/v2/token';
export const LOTE = 100;

export const hayCredenciales = () => Boolean(process.env.ZOHO_SHEETS_REFRESH_TOKEN);

// Misma zona que la conexión a la base (-06:00). Así la hora de las pestañas no depende de la zona del servidor.
const DESFASE_MIN = -6 * 60;

/**
 * Fecha y hora como texto dd/mm/aaaa hh:mm AM|PM (formato de las pestañas), en la zona de la base.
 * Devuelve "" si no hay fecha válida. Función pura.
 */
export function fechaHora(d) {
  if (!d) return '';
  const instante = new Date(d).getTime();
  if (Number.isNaN(instante)) return '';
  const f = new Date(instante + DESFASE_MIN * 60000);
  const p = (n) => String(n).padStart(2, '0');
  const h24 = f.getUTCHours();
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${p(f.getUTCDate())}/${p(f.getUTCMonth() + 1)}/${f.getUTCFullYear()} ${p(h12)}:${p(f.getUTCMinutes())} ${h24 < 12 ? 'AM' : 'PM'}`;
}

export async function tokenDeAcceso() {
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

/** Llama a un método de la API sobre una pestaña. Lanza error si Zoho lo rechaza. */
export async function llamarHoja(token, hoja, metodo, extra = {}) {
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
  if (!r.ok || d.status === 'failure') throw new Error(`Zoho (${metodo}, ${hoja}): ${d.error_message || `HTTP ${r.status}`}`);
  return d;
}

/** Lee las filas de una pestaña. Lanza error si ya hay tantas que no caben en una lectura. */
export async function leerFilas(token, hoja, columnas, limite = 5000) {
  const d = await llamarHoja(token, hoja, 'worksheet.records.fetch', { row_count: limite, column_count: columnas });
  const recs = d.records || [];
  if (recs.length >= limite)
    throw new Error(`La pestaña "${hoja}" tiene ${limite} filas o más; hay que ampliar la lectura.`);
  return recs;
}

/**
 * Zoho descarta en silencio los valores de las columnas cuyo encabezado no
 * coincide con el nombre que enviamos. Si hay filas, lo comprobamos aquí.
 */
export function comprobarEncabezados(recs, encabezados, hoja) {
  if (recs.length === 0) return;
  const faltan = encabezados.filter((h) => !(h in recs[0]));
  if (faltan.length)
    throw new Error(`Encabezados que no coinciden en "${hoja}": ${faltan.join(', ')}. Revisa la fila 1 (sin espacios al inicio ni al final).`);
}

/**
 * Corrige la primera fila cuya columna `columna` vale `valor` (coincidencia exacta).
 * Usa el endpoint de actualización por criterio (POST /updaterecords). Devuelve las filas cambiadas (0 si no hay coincidencia).
 */
export async function actualizarFila(token, hoja, { columna, valor, datos }) {
  const r = await fetch(`${API}/updaterecords`, {
    method: 'POST',
    headers: { Authorization: `Zoho-oauthtoken ${token}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      resource_id: process.env.ZOHO_SHEETS_DOC_ID,
      worksheet_name: hoja,
      criteria_json: JSON.stringify([{ key: columna, operator: 'EQUALS', matcher: String(valor), type: 'String' }]),
      first_match_only: 'true',
      is_case_sensitive: 'true',
      data: JSON.stringify(datos),
    }),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || d.status === 'failure') throw new Error(`Zoho (actualizar, ${hoja}): ${d.error_message || `HTTP ${r.status}`}`);
  return Number(d.no_of_affected_rows ?? 0);
}

/** Agrega filas al final de la pestaña, en lotes. */
export async function agregarFilas(token, hoja, filas) {
  for (let i = 0; i < filas.length; i += LOTE) {
    await llamarHoja(token, hoja, 'worksheet.records.add', { json_data: JSON.stringify(filas.slice(i, i + LOTE)) });
  }
  return filas.length;
}

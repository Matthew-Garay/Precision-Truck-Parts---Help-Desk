/**
 * revisar-hojas-insumos.js
 *
 * Revisa los encabezados (fila 1) de las pestañas de insumos en Zoho Sheets y avisa qué columnas
 * faltan o no coinciden. Zoho descarta en silencio lo que va en una columna sin encabezado igual,
 * así que la foto o la fecha pueden no llegar aunque el sistema no marque error.
 * Solo lee; no escribe nada. Una pestaña sin filas no se puede revisar todavía.
 *
 * Uso:
 *   node --import ./server/load-env.js server/scripts/revisar-hojas-insumos.js
 *
 * @module server/scripts/revisar-hojas-insumos
 * @exports (ninguno: punto de entrada / efectos)
 */
import '../load-env.js';
import pool from '../config/db.js';
import { tokenDeAcceso, llamarHoja, comprobarEncabezados } from '../services/zoho-sheets.js';
import {
  HOJA, ENCABEZADOS, HOJA_ENTRADAS, ENCABEZADOS_ENTRADAS, HOJA_AJUSTES, ENCABEZADOS_AJUSTES,
  HOJA_SALIDAS, ENCABEZADOS_SALIDAS, HOJA_CUADRE, ENCABEZADOS_CUADRE,
} from '../services/sheets-inventario.js';

const PESTANAS = [
  [HOJA, ENCABEZADOS],
  [HOJA_ENTRADAS, ENCABEZADOS_ENTRADAS],
  [HOJA_AJUSTES, ENCABEZADOS_AJUSTES],
  [HOJA_SALIDAS, ENCABEZADOS_SALIDAS],
  [HOJA_CUADRE, ENCABEZADOS_CUADRE],
];

let conProblemas = 0;
try {
  const token = await tokenDeAcceso();
  for (const [hoja, encabezados] of PESTANAS) {
    try {
      // Una sola fila basta para ver las claves (encabezados) que devuelve Zoho.
      const d = await llamarHoja(token, hoja, 'worksheet.records.fetch', { row_count: 1, column_count: encabezados.length });
      if (!d.records?.length) {
        console.log(`${hoja}: sin filas; los encabezados se revisan al cargar.`);
        continue;
      }
      comprobarEncabezados(d.records, encabezados, hoja);
      console.log(`${hoja}: encabezados correctos.`);
    } catch (err) {
      conProblemas++;
      console.log(`${hoja}: ${err.message}`);
      console.log(`  Fila 1 esperada: ${encabezados.join(' | ')}`);
    }
  }
} catch (err) {
  console.error('No se pudo revisar las hojas:', err.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
if (conProblemas) process.exitCode = 1;

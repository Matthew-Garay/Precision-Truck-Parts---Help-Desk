/**
 * cargar-inventario-hoja.js
 *
 * Carga el inventario de insumos en la pestaña "Inventario de insumos" de Zoho Sheets.
 * Solo carga en una pestaña sin filas: para volver a cargarla, borra las filas de datos
 * (deja la fila 1 con los encabezados) y corre el script de nuevo.
 *
 * Por defecto solo cuenta las filas. Con --escribir hace la carga.
 *
 * Uso:
 *   node --import ./server/load-env.js server/scripts/cargar-inventario-hoja.js
 *   node --import ./server/load-env.js server/scripts/cargar-inventario-hoja.js --escribir
 *
 * @module server/scripts/cargar-inventario-hoja
 * @exports (ninguno: punto de entrada / efectos)
 */
import '../load-env.js';
import pool from '../config/db.js';
import { cargarInventario } from '../services/sheets-inventario.js';

const escribir = process.argv.includes('--escribir');

try {
  const r = await cargarInventario({ prueba: !escribir });
  if (r.prueba) {
    console.log(`Filas que se cargarían: ${r.total}. Nada se escribió. Para cargarlas, corre el script con --escribir.`);
  } else {
    console.log(`Filas cargadas: ${r.cargados}.`);
  }
} catch (err) {
  console.error('No se cargó el inventario:', err.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}

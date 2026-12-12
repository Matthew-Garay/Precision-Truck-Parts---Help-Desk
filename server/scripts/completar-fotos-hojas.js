/**
 * completar-fotos-hojas.js
 *
 * Pone la foto del insumo en las filas de Zoho Sheets que ya existían antes de la columna "Foto".
 * Requiere que cada pestaña de insumos tenga el encabezado "Foto" en la fila 1.
 * Hace una llamada por fila: ejecutarlo una vez y fuera de horas de captura.
 *
 * Uso:
 *   node --import ./server/load-env.js server/scripts/completar-fotos-hojas.js
 *
 * @module server/scripts/completar-fotos-hojas
 * @exports (ninguno: punto de entrada / efectos)
 */
import '../load-env.js';
import { completarFotos } from '../services/sheets-inventario.js';
import pool from '../config/db.js';

try {
  const r = await completarFotos();
  console.log(`Insumos con foto revisados: ${r.insumos}`);
  for (const [hoja, n] of Object.entries(r.movimientos)) console.log(`${hoja}: ${n} filas actualizadas`);
} catch (err) {
  console.error('No se completaron las fotos:', err.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}

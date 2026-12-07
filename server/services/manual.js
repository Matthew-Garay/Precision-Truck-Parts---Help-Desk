/**
 * manual.js
 *
 * Modelo de los manuales PDF técnicos. Viven en la tabla `documento` con
 * tipo = 'manual' (junto a los artículos; ver conocimiento.js).
 * Los administradores los suben y los empleados los consultan desde Manuales.
 *
 * Métodos:
 *
 *   getAll()
 *     Manuales del más reciente al más antiguo, con el nombre de su categoría.
 *     Campos: id_documento, nombre, descripcion, fecha_subida, fecha_cambio,
 *     ruta_pdf, id_categoria, nombre_categoria.
 *
 *   crear({ nombre, descripcion, ruta_pdf, id_categoria })
 *     Inserta un manual. ruta_pdf es relativa a storage (ej. /storage/Manuales/x.pdf).
 *     Retorna el id insertado.
 *
 *   actualizar(id, { nombre, descripcion, id_categoria })
 *     Cambia nombre, descripción y categoría. No toca el archivo en disco.
 *     Retorna true si existía.
 *
 *   getRuta(id)           ruta_pdf del manual, o null.
 *   actualizarFechaCambio(id)
 *   eliminar(id)          Borra el registro (el archivo lo borra el controlador). Retorna true si existía.
 *
 * @module server/services/manual
 * @requires ../config/db.js
 * @requires ../config/cache.js
 * @exports Manual (default)
 */
import pool from '../config/db.js';
import { cache } from '../config/cache.js';

const TTL_MANUAL = 5 * 60 * 1000; // 5 minutos
const CLAVE_LISTA = "manual:all";

const Manual = {

  getAll: async () => {
    const hit = cache.get(CLAVE_LISTA);
    if (hit) return hit;
    const [rows] = await pool.query(
      `SELECT d.id_documento, d.titulo AS nombre, d.resumen AS descripcion,
              d.fecha_creacion AS fecha_subida, d.fecha_cambio, d.ruta_pdf,
              d.id_categoria, c.nombre_categoria
       FROM documento d
       LEFT JOIN categoria c ON d.id_categoria = c.id_categoria
       WHERE d.tipo = 'manual'
       ORDER BY d.fecha_creacion DESC`
    );
    cache.set(CLAVE_LISTA, rows, TTL_MANUAL);
    return rows;
  },

  crear: async ({ nombre, descripcion, ruta_pdf, id_categoria }) => {
    const [result] = await pool.query(
      `INSERT INTO documento (tipo, titulo, resumen, ruta_pdf, id_categoria, publicado)
       VALUES ('manual', ?, ?, ?, ?, 1)`,
      [nombre, descripcion || null, ruta_pdf, id_categoria]
    );
    cache.del(CLAVE_LISTA);
    return result.insertId;
  },

  actualizar: async (id_documento, { nombre, descripcion, id_categoria }) => {
    const [result] = await pool.query(
      `UPDATE documento SET titulo = ?, resumen = ?, id_categoria = ?, fecha_cambio = NOW()
       WHERE id_documento = ? AND tipo = 'manual'`,
      [nombre, descripcion || null, id_categoria, id_documento]
    );
    cache.del(CLAVE_LISTA);
    return result.affectedRows > 0;
  },

  getRuta: async (id_documento) => {
    const [[row]] = await pool.query(
      `SELECT ruta_pdf FROM documento WHERE id_documento = ? AND tipo = 'manual' LIMIT 1`,
      [id_documento]
    );
    return row?.ruta_pdf || null;
  },

  actualizarFechaCambio: async (id_documento) => {
    await pool.query(
      `UPDATE documento SET fecha_cambio = NOW() WHERE id_documento = ? AND tipo = 'manual'`,
      [id_documento]
    );
  },

  eliminar: async (id_documento) => {
    const [result] = await pool.query(
      `DELETE FROM documento WHERE id_documento = ? AND tipo = 'manual'`,
      [id_documento]
    );
    cache.del(CLAVE_LISTA);
    return result.affectedRows > 0;
  },
};

export default Manual;

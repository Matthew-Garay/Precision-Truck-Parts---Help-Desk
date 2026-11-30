/**
 * alertas-stock.js — Insumos que generan alerta de stock crítico (notificaciones).
 *
 * Única fuente para las tres alertas (conexión de admin, revisión diaria y
 * aceptación de solicitudes). Excluye las categorías de CATEGORIAS_SIN_ALERTA.
 *
 * @module server/services/alertas-stock
 */
import { STOCK_BAJO, CATEGORIAS_SIN_ALERTA } from "../utils/stock.js";

/**
 * @param {import('mysql2/promise').Pool} pool
 * @param {number[]|null} ids  si se pasa, solo esos insumos
 * @returns {Promise<Array<{id_insumo:number,nombre:string,stock:number,imagen_url:string|null}>>}
 */
export async function insumosConStockCritico(pool, ids = null) {
  const filtroIds = ids ? "AND i.id_insumo IN (?)" : "";
  const params = ids ? [STOCK_BAJO, ids, CATEGORIAS_SIN_ALERTA] : [STOCK_BAJO, CATEGORIAS_SIN_ALERTA];
  const [rows] = await pool.query(
    `SELECT i.id_insumo, i.nombre, i.stock, i.imagen_url
       FROM insumo i
      WHERE i.stock <= ? ${filtroIds}
        AND NOT EXISTS (SELECT 1 FROM categoria c
                         WHERE c.id_categoria = i.id_categoria
                           -- Collation insensible a mayúsculas Y acentos: "Préstamo" = "prestamo"
                           AND c.nombre_categoria COLLATE utf8mb4_unicode_ci IN (?))
      ORDER BY i.stock ASC, i.nombre ASC`,
    params
  );
  return rows;
}

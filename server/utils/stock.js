/**
 * stock.js
 *
 * Límite ÚNICO de "stock bajo" para todo el servidor (alertas, etiquetas de
 * disponibilidad y el endpoint /insumos/stock-bajo). El cliente tiene su
 * espejo en client/src/utils/stock.js: si se cambia aquí, cambiarlo allá.
 *
 *   stock = 0              → Sin stock (agotado)
 *   0 < stock <= STOCK_BAJO → Stock bajo
 *   stock > STOCK_BAJO      → Disponible
 *
 * @module server/utils/stock
 */
export const STOCK_BAJO = 1;

/** Columna SQL `disponibilidad` calculada con el límite único. */
export const SQL_DISPONIBILIDAD = (alias = "i") => `CASE
           WHEN ${alias}.stock  = 0 THEN 'Sin stock'
           WHEN ${alias}.stock <= ${STOCK_BAJO} THEN 'Stock bajo'
           ELSE 'Disponible'
         END`;

/**
 * Categorías cuyos insumos NO generan alertas de stock crítico (notificaciones).
 * Comparación sin distinguir mayúsculas. "Adquisición" y "Préstamo de equipo" son
 * la misma categoría en la base ("Adquisición/Préstamo de Equipo").
 * Úsese con: NOT EXISTS (SELECT 1 FROM categoria c WHERE c.id_categoria = i.id_categoria AND LOWER(c.nombre_categoria) IN (?))
 */
export const CATEGORIAS_SIN_ALERTA = [
  "impresoras",
  "adquisición/préstamo de equipo",
  "adquisicion/prestamo de equipo",
  "préstamo de equipo",
  "adquisición",
  "infraestructura de conectividad y redes",
  "mantenimiento",
];

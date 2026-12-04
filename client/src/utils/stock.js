/**
 * stock.js
 *
 * Límite ÚNICO de "stock bajo" en el cliente (colores, contadores y Excel).
 * Espejo de server/utils/stock.js: si se cambia aquí, cambiarlo allá.
 *
 * @module client/utils/stock
 */
export const STOCK_BAJO = 1;

/** Color de semáforo para una cantidad de stock. */
export const colorStock = (n) => {
  const v = Number(n) || 0;
  return v === 0 ? "#dc2626" : v <= STOCK_BAJO ? "#d97706" : "#16a34a";
};

/**
 * Categorías cuyos insumos generan alertas de stock crítico (espejo de
 * CATEGORIAS_CON_ALERTA en server/utils/stock.js): etiquetas y consumibles de impresión.
 */
const CATEGORIAS_CON_ALERTA = ["etiquetas", "consumibles de impresion"];

/** Quita acentos y mayúsculas para comparar nombres de categoría. */
const normalizar = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();

/** true si el insumo es consumible de impresión o etiqueta (las únicas que avisan). */
export const esCategoriaConAlerta = (nombreCategoria) => CATEGORIAS_CON_ALERTA.includes(normalizar(nombreCategoria));

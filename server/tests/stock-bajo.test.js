/**
 * stock-bajo.test.js — La lista de stock bajo solo muestra consumibles
 * (Etiquetas y Consumibles de Impresión), igual que las alertas.
 */
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { prepararBD, cerrarBD } from "./_bd-prueba.js";

let pool, Insumo;

describe("stock bajo: solo consumibles", () => {
  before(async () => {
    await prepararBD();
    pool = (await import("../config/db.js")).default;
    Insumo = (await import("../services/insumo.js")).default;
    await pool.query(
      `INSERT INTO categoria (id_categoria, nombre_categoria) VALUES (2, 'Laptops'), (3, 'Etiquetas')
       ON DUPLICATE KEY UPDATE nombre_categoria = VALUES(nombre_categoria)`);
    await pool.query(
      `INSERT INTO insumo (id_insumo, nombre, id_categoria, stock, activo) VALUES
         (10, 'Laptop de prueba', 2, 0, 1),
         (11, 'Etiqueta de prueba', 3, 0, 1)`);
  });
  after(cerrarBD);

  test("no incluye insumos de otras categorías aunque tengan stock 0", async () => {
    const filas = await Insumo.getStockBajo();
    const nombres = filas.map(f => f.nombre);
    assert.ok(!nombres.includes("Laptop de prueba"), "una laptop no es consumible");
  });

  test("sí incluye Etiquetas y Consumibles de Impresión con stock bajo", async () => {
    const nombres = (await Insumo.getStockBajo()).map(f => f.nombre);
    assert.ok(nombres.includes("Etiqueta de prueba"));
    assert.ok(nombres.includes("Ribbon prueba"), "Consumibles de Impresión con stock 1");
  });
});

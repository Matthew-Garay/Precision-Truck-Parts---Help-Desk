/**
 * alertas-stock.test.js — Solo los consumibles (etiquetas y consumibles de impresión)
 * generan alertas de stock crítico.
 */
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { prepararBD, cerrarBD } from "./_bd-prueba.js";

let pool, alertas;

describe("alertas de stock crítico por categoría", () => {
  before(async () => {
    await prepararBD();
    pool    = (await import("../config/db.js")).default;
    alertas = (await import("../services/alertas-stock.js")).insumosConStockCritico;
    const cats = ["Etiquetas", "Consumibles de Impresión", "Impresoras", "Hardware", "Mantenimiento", "Accesorios de Energía"];
    for (const nombre of cats) {
      const [c] = await pool.query("INSERT INTO categoria (nombre_categoria) VALUES (?) ON DUPLICATE KEY UPDATE id_categoria = LAST_INSERT_ID(id_categoria)", [nombre]);
      await pool.query("INSERT INTO insumo (nombre, id_categoria, stock, estado) VALUES (?, ?, 0, 'Bueno')", [`Insumo de ${nombre}`, c.insertId]);
    }
  });
  after(cerrarBD);

  test("solo alertan etiquetas y consumibles de impresión", async () => {
    const nombres = (await alertas(pool)).map(r => r.nombre);
    assert.ok(nombres.includes("Insumo de Etiquetas"), "Etiquetas sí alerta");
    assert.ok(nombres.includes("Insumo de Consumibles de Impresión"), "Consumibles de Impresión sí alerta");
    for (const otro of ["Impresoras", "Hardware", "Mantenimiento", "Accesorios de Energía"]) {
      assert.ok(!nombres.includes(`Insumo de ${otro}`), `${otro} no debe alertar`);
    }
  });

  test("con ids: solo esos insumos, y los que no son consumibles siguen fuera", async () => {
    const [ids] = await pool.query("SELECT id_insumo FROM insumo");
    const r = await alertas(pool, ids.map(x => x.id_insumo));
    assert.ok(r.every(x => !x.nombre.includes("Hardware")));
    assert.ok(r.some(x => x.nombre === "Insumo de Etiquetas"));
  });
});

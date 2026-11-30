/**
 * alertas-stock.test.js — Las categorías excluidas no generan alertas de stock crítico.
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
    const cats = ["Impresoras", "Adquisición/Préstamo de Equipo", "Infraestructura de Conectividad y Redes", "Mantenimiento", "Hardware"];
    for (const nombre of cats) {
      const [c] = await pool.query("INSERT INTO categoria (nombre_categoria) VALUES (?)", [nombre]);
      await pool.query("INSERT INTO insumo (nombre, id_categoria, stock, estado) VALUES (?, ?, 0, 'Bueno')", [`Insumo de ${nombre}`, c.insertId]);
    }
    const [ok] = await pool.query("INSERT INTO categoria (nombre_categoria) VALUES ('Accesorios de Energía')");
    await pool.query("INSERT INTO insumo (nombre, id_categoria, stock, estado) VALUES ('Insumo de Accesorios', ?, 0, 'Bueno')", [ok.insertId]);
  });
  after(cerrarBD);

  test("solo generan alerta las categorías que no están excluidas", async () => {
    const nombres = (await alertas(pool)).map(r => r.nombre);
    assert.ok(nombres.includes("Insumo de Hardware"), "Hardware sí alerta");
    assert.ok(nombres.includes("Insumo de Accesorios"), "Accesorios de Energía sí alerta");
    for (const excluido of ["Impresoras", "Adquisición/Préstamo de Equipo", "Infraestructura de Conectividad y Redes", "Mantenimiento"]) {
      assert.ok(!nombres.includes(`Insumo de ${excluido}`), `${excluido} no debe alertar`);
    }
  });

  test("con ids: solo esos insumos, y las excluidas siguen fuera", async () => {
    const [ids] = await pool.query("SELECT id_insumo FROM insumo");
    const r = await alertas(pool, ids.map(x => x.id_insumo));
    assert.ok(r.every(x => !x.nombre.includes("Impresoras")));
    assert.ok(r.some(x => x.nombre === "Insumo de Hardware"));
  });
});

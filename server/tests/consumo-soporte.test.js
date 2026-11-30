/**
 * consumo-soporte.test.js — El consumo "de soporte" solo cuenta categorías de soporte.
 */
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { prepararBD, cerrarBD } from "./_bd-prueba.js";

let pool, MI;
const hoy = () => {
  const d = new Date(); const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

describe("consumo de soporte", () => {
  before(async () => {
    await prepararBD();
    pool = (await import("../config/db.js")).default;
    MI   = (await import("../services/movimiento-inventario.js")).default;
    const [r1] = await pool.query("INSERT INTO categoria (nombre_categoria) VALUES ('Herramientas')");
    const [r2] = await pool.query("INSERT INTO categoria (nombre_categoria) VALUES ('Hardware')");
    const [a] = await pool.query("INSERT INTO insumo (nombre, id_categoria, stock, estado) VALUES ('Pinza', ?, 10, 'Bueno')", [r1.insertId]);
    const [b] = await pool.query("INSERT INTO insumo (nombre, id_categoria, stock, estado) VALUES ('Teclado', ?, 10, 'Bueno')", [r2.insertId]);
    const salida = (id, cant) => pool.query(
      "INSERT INTO movimiento_inventario (id_insumo, tipo, cantidad, stock_anterior, stock_nuevo, id_empleado, motivo, fecha, fecha_registro) VALUES (?, 'Salida', ?, 10, ?, 1, 'prueba', NOW(), NOW())",
      [id, cant, 10 - cant]);
    await salida(a.insertId, 3);
    await salida(b.insertId, 5);
  });
  after(cerrarBD);

  test("todo el consumo suma las dos salidas", async () => {
    const d = hoy();
    const r = await MI.consumo({ desde: d, hasta: d, ambito: "todos" });
    assert.equal(r.totales.piezas, 8);
  });

  test("el ámbito soporte solo cuenta las categorías de soporte", async () => {
    const d = hoy();
    const r = await MI.consumo({ desde: d, hasta: d, ambito: "soporte" });
    assert.equal(r.totales.piezas, 3, "solo la pinza (Herramientas) es de soporte");
  });
});

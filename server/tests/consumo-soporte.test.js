/**
 * consumo-soporte.test.js — El consumo interno de soporte cuenta solo los movimientos
 * marcados como uso "soporte_interno"; las entregas a usuarios no entran.
 */
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { prepararBD, cerrarBD } from "./_bd-prueba.js";

let pool, MI;
const hoy = () => {
  const d = new Date(); const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

describe("consumo interno de soporte", () => {
  before(async () => {
    await prepararBD();
    pool = (await import("../config/db.js")).default;
    MI   = (await import("../services/movimiento-inventario.js")).default;
    const [a] = await pool.query("INSERT INTO insumo (nombre, id_categoria, stock, estado) VALUES ('Pinza', 1, 10, 'Bueno')");
    const salida = (id, cant, uso) => pool.query(
      "INSERT INTO movimiento_inventario (id_insumo, tipo, uso, cantidad, stock_anterior, stock_nuevo, id_empleado, motivo, fecha, fecha_registro) VALUES (?, 'Salida', ?, ?, 10, ?, 1, 'prueba', NOW(), NOW())",
      [id, uso, cant, 10 - cant]);
    await salida(a.insertId, 3, "soporte_interno");
    await salida(a.insertId, 5, "entrega");
  });
  after(cerrarBD);

  test("el consumo total suma todas las salidas", async () => {
    const d = hoy();
    const r = await MI.consumo({ desde: d, hasta: d, ambito: "todos" });
    assert.equal(r.totales.piezas, 8);
  });

  test("el ámbito soporte solo cuenta el consumo interno de soporte", async () => {
    const d = hoy();
    const r = await MI.consumo({ desde: d, hasta: d, ambito: "soporte" });
    assert.equal(r.totales.piezas, 3, "las entregas a usuarios no cuentan como soporte");
  });
});

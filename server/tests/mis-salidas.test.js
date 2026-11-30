/**
 * mis-salidas.test.js — Lo que ve el rol Usuario en el historial de salidas de su sucursal.
 *
 * El usuario ve las salidas de su sucursal, pero NO el stock antes/después,
 * ni quién registró la salida. Administración ve todo.
 */
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { prepararBD, cerrarBD, respuesta } from "./_bd-prueba.js";

let inv, pool;
const USUARIO = { id_empleado: 3, id_rol: 2, id_sucursal: 1 };
const ADMIN   = { id_empleado: 1, id_rol: 1, id_sucursal: 1 };

const llamar = async (usuario) => {
  const res = respuesta();
  await inv.getSalidasMiSucursal({ usuario, query: {}, headers: {} }, res);
  return res;
};

describe("historial de salidas de la sucursal", () => {
  before(async () => {
    await prepararBD();
    inv  = await import("../controllers/inventario-controller.js");
    pool = (await import("../config/db.js")).default;
    await pool.query("UPDATE empleado SET id_sucursal = 1 WHERE id_empleado = 3");
    const [filasIns] = await pool.query("SELECT id_insumo FROM insumo ORDER BY id_insumo LIMIT 1");
    const ins = filasIns[0];
    await pool.query(
      `INSERT INTO movimiento_inventario
         (id_insumo, tipo, cantidad, stock_anterior, stock_nuevo, id_empleado, id_sucursal_destino, motivo, fecha, fecha_registro)
       VALUES (?, 'Salida', 3, 10, 7, 1, 1, 'Prueba de salida', NOW(), NOW())`,
      [ins.id_insumo]);
  });
  after(cerrarBD);

  test("el usuario no recibe stock antes/después ni quién registró la salida", async () => {
    const res = await llamar(USUARIO);
    assert.equal(res.statusCode, 200, JSON.stringify(res.body));
    assert.ok(res.body.rows.length >= 1, "debe ver la salida de su sucursal");
    for (const fila of res.body.rows) {
      assert.equal("stock_anterior" in fila, false, "no debe ver stock anterior");
      assert.equal("stock_nuevo" in fila, false, "no debe ver stock nuevo");
      assert.equal("id_empleado" in fila, false, "no debe ver quién registró");
      assert.equal("nombre_responsable" in fila, false, "no debe ver al responsable");
    }
  });

  test("administración sigue viendo el stock antes/después", async () => {
    const res = await llamar(ADMIN);
    assert.equal(res.statusCode, 200);
    const fila = res.body.rows.find(r => r.motivo === "Prueba de salida");
    assert.ok(fila, "la salida de prueba debe aparecer");
    assert.equal(fila.stock_anterior, 10);
    assert.equal(fila.stock_nuevo, 7);
  });
});

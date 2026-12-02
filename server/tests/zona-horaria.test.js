/**
 * zona-horaria.test.js — NOW() de MySQL debe dar la hora de México (-06:00)
 * aunque el servidor MySQL esté en UTC; si no, los movimientos registrados de
 * noche caen en el día siguiente y los reportes por fecha salen en cero.
 */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { prepararBD, cerrarBD } from "./_bd-prueba.js";

let pool;
before(async () => {
  await prepararBD();
  pool = (await import("../config/db.js")).default;
});
after(cerrarBD);

test("NOW() en el pool usa la zona -06:00, no la del servidor", async () => {
  const [[r]] = await pool.query("SELECT TIMESTAMPDIFF(MINUTE, UTC_TIMESTAMP(), NOW()) AS minutos");
  assert.equal(r.minutos, -360);
});

/**
 * resumen-empleado.test.js — Totales del historial del usuario calculados en el servidor.
 *
 * Antes el cliente pedía limit=2000 para contar, pero el servidor corta en 200:
 * con más de 200 tickets los totales y la satisfacción salían mal.
 */
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { prepararBD, cerrarBD, respuesta } from "./_bd-prueba.js";

let ctrl, pool;
const reqUsuario = (extra = {}, id = 3) => ({
  usuario: { id_empleado: id, id_rol: 2 }, params: {}, query: {}, body: {}, headers: {}, files: [], ...extra,
});
const llamar = async (fn, req) => { const res = respuesta(); await fn(req, res); return res; };

describe("resumen del historial del empleado", () => {
  before(async () => {
    await prepararBD();
    ctrl = await import("../controllers/tickets-controller.js");
    pool = (await import("../config/db.js")).default;
    const ids = [];
    for (const titulo of ["Uno", "Dos", "Tres"]) {
      const r = await llamar(ctrl.crearTicket, reqUsuario({
        body: { titulo, descripcion: "No enciende", prioridad: "Media", id_categoria: "1" },
      }));
      ids.push(r.body.id_ticket);
    }
    await pool.query("UPDATE ticket SET estatus='Resuelto', fecha_resuelto=NOW(), calificacion=4 WHERE id_ticket=?", [ids[0]]);
    await pool.query("UPDATE ticket SET estatus='No Resuelto', fecha_resuelto=NOW() WHERE id_ticket=?", [ids[1]]);
  });
  after(cerrarBD);

  test("cuenta por estatus, promedia la calificación y lista categorías", async () => {
    const res = await llamar(ctrl.getResumenEmpleado, reqUsuario({ params: { id_empleado: "3" } }));
    assert.equal(res.statusCode, 200, JSON.stringify(res.body));
    assert.deepEqual(res.body, {
      total: 3, resueltos: 1, activos: 1, no_resueltos: 1,
      calificaciones: { cantidad: 1, promedio: 4 },
      categorias: ["Consumibles de Impresión"],
    });
  });

  test("un usuario no puede ver el resumen de otro", async () => {
    const res = await llamar(ctrl.getResumenEmpleado, reqUsuario({ params: { id_empleado: "1" } }));
    assert.equal(res.statusCode, 403);
  });

  test("sin tickets devuelve ceros y promedio nulo", async () => {
    const res = await llamar(ctrl.getResumenEmpleado, { usuario: { id_empleado: 1, id_rol: 1 }, params: { id_empleado: "1" } });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body.calificaciones, { cantidad: 0, promedio: null });
    assert.equal(res.body.total, 0);
  });
});

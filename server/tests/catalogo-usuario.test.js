/**
 * catalogo-usuario.test.js — El rol Usuario no ve la cifra de stock, pero sí
 * la disponibilidad ("Disponible" o "Stock bajo"), para no enterarse hasta
 * enviar la solicitud de que no alcanza.
 */
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { prepararBD, cerrarBD, respuesta, reqAdmin } from "./_bd-prueba.js";

let ctrl;
const reqUsuario = () => ({ usuario: { id_empleado: 3, id_rol: 2 }, params: {}, query: {}, body: {}, headers: {} });
const llamar = async (fn, req) => { const res = respuesta(); await fn(req, res); return res; };

describe("catálogo de insumos para el usuario", () => {
  before(async () => {
    await prepararBD();
    ctrl = await import("../controllers/insumos-controller.js");
  });
  after(cerrarBD);

  test("sin cifra de stock pero con disponibilidad", async () => {
    const res = await llamar(ctrl.getInsumos, reqUsuario());
    assert.equal(res.statusCode ?? 200, 200);
    assert.ok(res.body.length > 0);
    for (const i of res.body) {
      assert.equal(i.stock, undefined, `${i.nombre}: no debe traer stock`);
      assert.ok(["Disponible", "Stock bajo"].includes(i.disponibilidad), `${i.nombre}: ${i.disponibilidad}`);
    }
  });

  test("el administrador sigue viendo la cifra", async () => {
    const res = await llamar(ctrl.getInsumos, reqAdmin());
    assert.equal(typeof res.body[0].stock, "number");
  });
});

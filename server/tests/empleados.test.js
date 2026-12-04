/**
 * empleados.test.js — Eliminar empleados: borrado físico o lógico según sus registros.
 *
 *   - Sin tickets ni solicitudes de insumos → se borra la fila (y su historial de accesos).
 *   - Con tickets o solicitudes → borrado lógico: deja de listarse, queda inactivo y
 *     sin sesiones, y su registro se conserva.
 */
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { prepararBD, cerrarBD, respuesta, reqAdmin } from "./_bd-prueba.js";

let auth, pool, Empleado;
const llamar = async (fn, req) => { const res = respuesta(); await fn(reqAdmin(req), res); return res; };

describe("eliminar empleado (físico o lógico según sus registros)", () => {
  before(async () => {
    await prepararBD();
    auth = await import("../controllers/auth-controller.js");
    pool = (await import("../config/db.js")).default;
    Empleado = (await import("../services/empleado.js")).default;
  });
  after(cerrarBD);

  test("sin tickets ni solicitudes: el empleado se borra por completo", async () => {
    const res = await llamar(auth.eliminarEmpleado, { params: { id: "3" } });
    assert.equal(res.statusCode, 200, JSON.stringify(res.body));
    assert.equal(res.body.modo, "borrado");
    const [[fila]] = await pool.query("SELECT id_empleado FROM empleado WHERE id_empleado = 3");
    assert.equal(fila, undefined, "la fila debe haberse borrado");
  });

  test("eliminar de nuevo a un empleado borrado responde 404", async () => {
    const res = await llamar(auth.eliminarEmpleado, { params: { id: "3" } });
    assert.equal(res.statusCode, 404);
  });

  test("con tickets: solo se desactiva, sale de Personal y conserva su registro", async () => {
    await pool.query(
      "INSERT INTO ticket (folio_ticket, titulo, descripcion, id_empleado, id_categoria) VALUES ('TK-PRUEBA-1', 'Prueba', 'Prueba', 2, 1)"
    );
    const res = await llamar(auth.eliminarEmpleado, { params: { id: "2" } });
    assert.equal(res.statusCode, 200, JSON.stringify(res.body));
    assert.equal(res.body.modo, "desactivado");
    const [[fila]] = await pool.query("SELECT eliminado, estatus, id_elimino, token_version FROM empleado WHERE id_empleado = 2");
    assert.ok(fila, "la fila debe seguir existiendo");
    assert.equal(fila.eliminado, 1);
    assert.equal(fila.estatus, "Inactivo");
    assert.equal(fila.id_elimino, 1);
    assert.equal(fila.token_version, 1, "sus sesiones deben quedar invalidadas");
    const lista = await Empleado.getAll();
    assert.ok(!lista.some(e => e.id_empleado === 2), "no debe listarse");
  });

  test("un empleado desactivado no se puede editar ni reactivar", async () => {
    const res = await llamar(auth.updateEmpleadoAdmin, { params: { id: "2" }, body: { estatus: "Activo" } });
    assert.equal(res.statusCode, 404);
    const [[fila]] = await pool.query("SELECT estatus FROM empleado WHERE id_empleado = 2");
    assert.equal(fila.estatus, "Inactivo");
  });

  test("con solicitud de insumos también se desactiva en lugar de borrarse", async () => {
    const id = await Empleado.crear({
      nombre: "Solicitante", ap_paterno: "Prueba", email: "solicitante@prueba.test",
      password: "x", id_rol: 2, id_departamento: 2, id_sucursal: 2,
    });
    await pool.query(
      "INSERT INTO solicitud (folio_solicitud, id_empleado) VALUES ('SOL-PRUEBA-1', ?)", [id]
    );
    const res = await llamar(auth.eliminarEmpleado, { params: { id: String(id) } });
    assert.equal(res.statusCode, 200, JSON.stringify(res.body));
    assert.equal(res.body.modo, "desactivado");
    const [[fila]] = await pool.query("SELECT eliminado FROM empleado WHERE id_empleado = ?", [id]);
    assert.equal(fila.eliminado, 1);
  });

  test("nadie puede eliminarse a sí mismo", async () => {
    const res = await llamar(auth.eliminarEmpleado, { params: { id: "1" } });
    assert.equal(res.statusCode, 409);
  });

  test("no se puede eliminar al último administrador activo", async () => {
    // El admin 2 quedó desactivado: el admin 1 es el único activo.
    const res = respuesta();
    await auth.eliminarEmpleado({ usuario: { id_empleado: 99, id_rol: 1 }, params: { id: "1" }, body: {} }, res);
    assert.equal(res.statusCode, 409);
    const [[fila]] = await pool.query("SELECT eliminado FROM empleado WHERE id_empleado = 1");
    assert.equal(fila.eliminado, 0);
  });

  test("ID inválido responde 400", async () => {
    const res = await llamar(auth.eliminarEmpleado, { params: { id: "abc" } });
    assert.equal(res.statusCode, 400);
  });
});

/**
 * perfil.test.js — Configuración de perfil: cambiar datos y contraseña sin contraseña
 * actual ni código. La validación de la contraseña nueva y los permisos siguen activos.
 */
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import bcrypt from "bcryptjs";
import { prepararBD, cerrarBD, respuesta } from "./_bd-prueba.js";

let auth, pool, schemas;
const NUEVA = "Nueva#2026x";

const cambiar = async (body) => {
  const res = respuesta();
  await auth.actualizarPerfil({ usuario: { id_empleado: 3, id_rol: 2 }, params: { id: "3" }, body, headers: {} }, res);
  return res;
};
const hashDe3 = async () => (await pool.query("SELECT password FROM empleado WHERE id_empleado = 3"))[0][0].password;
const correoDe3 = async () => (await pool.query("SELECT email FROM empleado WHERE id_empleado = 3"))[0][0].email.toLowerCase();

describe("perfil: datos y contraseña sin contraseña actual", () => {
  before(async () => {
    await prepararBD();
    auth    = await import("../controllers/auth-controller.js");
    schemas = await import("../middlewares/validate.js");
    pool    = (await import("../config/db.js")).default;
    await pool.query("UPDATE empleado SET password = ?, email = 'usuario3@empresa.test' WHERE id_empleado = 3", [await bcrypt.hash("Actual#2026", 4)]);
  });
  after(cerrarBD);

  test("cambiar la contraseña sin contraseña actual ni código sí funciona", async () => {
    const res = await cambiar({ password_nueva: NUEVA });
    assert.equal(res.statusCode, 200, JSON.stringify(res.body));
    assert.ok(await bcrypt.compare(NUEVA, await hashDe3()));
  });

  test("cambiar el correo sin ningún código sí funciona", async () => {
    const res = await cambiar({ email: "otro3@empresa.test" });
    assert.equal(res.statusCode, 200, JSON.stringify(res.body));
    assert.equal(await correoDe3(), "otro3@empresa.test");
  });

  test("actualizar solo datos (sin contraseña ni correo) funciona", async () => {
    const res = await cambiar({ nombre: "Usuario", ap_paterno: "Tres" });
    assert.equal(res.statusCode, 200, JSON.stringify(res.body));
  });

  test("la contraseña nueva debe cumplir la política (esquema)", () => {
    assert.throws(() => schemas.schemaActualizarPerfil.parse({ password_nueva: "corta" }));
    assert.doesNotThrow(() => schemas.schemaActualizarPerfil.parse({ password_nueva: NUEVA }));
  });

  test("el esquema ya no pide contraseña actual ni código", () => {
    assert.doesNotThrow(() => schemas.schemaActualizarPerfil.parse({ nombre: "Ana", email: "ana@empresa.test" }));
  });

  test("nadie puede cambiar el perfil de otro usuario", async () => {
    const res = respuesta();
    await auth.actualizarPerfil({ usuario: { id_empleado: 2, id_rol: 2 }, params: { id: "3" }, body: { nombre: "X" }, headers: {} }, res);
    assert.equal(res.statusCode, 403);
  });
});

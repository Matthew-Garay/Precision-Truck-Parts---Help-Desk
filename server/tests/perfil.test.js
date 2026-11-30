/**
 * perfil.test.js — Cambio de contraseña y de correo desde "Configuración".
 *
 * Ambos cambios exigen el código de 6 dígitos que llega al correo registrado
 * (ver controllers/codigo-perfil.js). Sin código, o con uno incorrecto, no cambia nada.
 */
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import bcrypt from "bcryptjs";
import { prepararBD, cerrarBD, respuesta } from "./_bd-prueba.js";

let auth, pool, codigoPerfil, schemas;
const ACTUAL = "Actual#2026";
const NUEVA  = "Nueva#2026x";

const cambiar = async (body) => {
  const res = respuesta();
  await auth.actualizarPerfil({ usuario: { id_empleado: 3, id_rol: 2 }, params: { id: "3" }, body, headers: {} }, res);
  return res;
};
const hashDe3 = async () => (await pool.query("SELECT password FROM empleado WHERE id_empleado = 3"))[0][0].password;
const correoDe3 = async () => (await pool.query("SELECT email FROM empleado WHERE id_empleado = 3"))[0][0].email.toLowerCase();

describe("cambio de contraseña en el perfil", () => {
  before(async () => {
    await prepararBD();
    auth        = await import("../controllers/auth-controller.js");
    codigoPerfil = await import("../controllers/codigo-perfil.js");
    schemas     = await import("../middlewares/validate.js");
    pool        = (await import("../config/db.js")).default;
    await pool.query("UPDATE empleado SET password = ? WHERE id_empleado = 3", [await bcrypt.hash(ACTUAL, 4)]);
  });
  after(cerrarBD);

  test("sin código: 400 y no cambia", async () => {
    const antes = await hashDe3();
    const res = await cambiar({ password_nueva: NUEVA });
    assert.equal(res.statusCode, 400);
    assert.equal(await hashDe3(), antes);
  });

  test("código incorrecto: 400 (no 401, para no cerrar la sesión) y no cambia", async () => {
    await codigoPerfil.generarCodigoPerfil(3);
    const antes = await hashDe3();
    const res = await cambiar({ codigo: "000000", password_nueva: NUEVA });
    assert.equal(res.statusCode, 400);
    assert.equal(await hashDe3(), antes);
  });

  test("código correcto sí cambia, y el código se usa una sola vez", async () => {
    const codigo = await codigoPerfil.generarCodigoPerfil(3);
    const res = await cambiar({ codigo, password_nueva: NUEVA });
    assert.equal(res.statusCode, 200, JSON.stringify(res.body));
    assert.ok(await bcrypt.compare(NUEVA, await hashDe3()));
    const otra = await cambiar({ codigo, password_nueva: "Otra#2026y" });
    assert.equal(otra.statusCode, 400, "el código ya no sirve");
  });

  test("el esquema exige el código cuando hay contraseña nueva", () => {
    assert.throws(() => schemas.schemaActualizarPerfil.parse({ password_nueva: NUEVA }));
    assert.doesNotThrow(() => schemas.schemaActualizarPerfil.parse({ password_nueva: NUEVA, codigo: "123456" }));
  });

  test("después de 5 intentos fallidos el código deja de servir", async () => {
    const codigo = await codigoPerfil.generarCodigoPerfil(3);
    for (let i = 0; i < 5; i++) await cambiar({ codigo: "000000", password_nueva: NUEVA });
    const res = await cambiar({ codigo, password_nueva: NUEVA });
    assert.equal(res.statusCode, 400);
  });

  // ── Correo: también exige código ──
  test("guardar el mismo correo (cambiando solo el nombre) no pide código", async () => {
    await pool.query("UPDATE empleado SET email = 'usuario3@empresa.test' WHERE id_empleado = 3");
    const res = await cambiar({ nombre: "Usuario", ap_paterno: "Tres", email: "Usuario3@empresa.test" });
    assert.equal(res.statusCode, 200, JSON.stringify(res.body));
  });

  test("cambiar el correo sin código: 400 y no cambia", async () => {
    const res = await cambiar({ email: "otro3@empresa.test" });
    assert.equal(res.statusCode, 400);
    assert.equal(await correoDe3(), "usuario3@empresa.test");
  });

  test("cambiar el correo con código correcto sí cambia", async () => {
    const codigo = await codigoPerfil.generarCodigoPerfil(3);
    const res = await cambiar({ email: "otro3@empresa.test", codigo });
    assert.equal(res.statusCode, 200, JSON.stringify(res.body));
    assert.equal(await correoDe3(), "otro3@empresa.test");
  });

  test("nadie puede cambiar el perfil de otro usuario", async () => {
    const res = respuesta();
    await auth.actualizarPerfil({ usuario: { id_empleado: 2, id_rol: 2 }, params: { id: "3" }, body: { nombre: "X" }, headers: {} }, res);
    assert.equal(res.statusCode, 403);
  });
});

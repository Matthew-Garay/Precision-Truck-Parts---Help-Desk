/**
 * alta-acceso.test.js — Alta de empleado con "enviar acceso por correo": el
 * administrador no elige ni conoce la contraseña; la persona recibe un código
 * (vigente 48 h) para crear la suya con el flujo de recuperación.
 */
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { prepararBD, cerrarBD, respuesta, reqAdmin } from "./_bd-prueba.js";

let auth, reset, schemas;
const llamar = async (fn, req) => { const res = respuesta(); await fn(reqAdmin(req), res); return res; };
const base = { nombre: "Persona", ap_paterno: "Nueva", id_rol: 2, id_departamento: 1 };

describe("alta de empleado con acceso por correo", () => {
  before(async () => {
    await prepararBD();
    auth = await import("../controllers/auth-controller.js");
    reset = await import("../controllers/reset-controller.js");
    schemas = await import("../middlewares/validate.js");
  });
  after(cerrarBD);

  test("el esquema acepta el alta sin contraseña si se envía el acceso", () => {
    assert.doesNotThrow(() => schemas.schemaCrearEmpleado.parse({ ...base, email: "nueva@empresa.test", enviar_acceso: true }));
  });

  test("sin enviar acceso la contraseña sigue siendo obligatoria", () => {
    assert.throws(() => schemas.schemaCrearEmpleado.parse({ ...base, email: "otra@empresa.test" }));
  });

  test("crea la cuenta y deja un código vigente 48 horas para esa persona", async () => {
    const res = await llamar(auth.crearEmpleado, { body: { ...base, email: "nueva@empresa.test", enviar_acceso: true } });
    assert.equal(res.statusCode, 201, JSON.stringify(res.body));
    const codigo = reset.codigoPendiente("nueva@empresa.test");
    assert.ok(codigo, "debe haber un código pendiente");
    assert.ok(codigo.expiraEn - Date.now() > 47 * 3600e3, "vigencia de 48 h");
    assert.equal(typeof res.body.acceso_enviado, "boolean");
  });

  test("la contraseña generada no es conocida: el inicio con una contraseña cualquiera falla", async () => {
    const res = respuesta();
    await auth.login({ body: { email: "nueva@empresa.test", password: "Cualquiera#2026" }, ip: "203.0.113.5", headers: {} }, res);
    assert.equal(res.statusCode, 401);
  });
});

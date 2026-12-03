/**
 * login-seguridad.test.js — Inicio de sesión: sin enumeración de usuarios,
 * límite de intentos por correo, y el JWT solo en cookie httpOnly.
 */
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "http";
import express from "express";
import cookieParser from "cookie-parser";
import bcrypt from "bcryptjs";
import { prepararBD, cerrarBD } from "./_bd-prueba.js";

const PASSWORD = "Clave-prueba-123";
const CORREO_ACTIVO = "usuario3@prueba.test";
const CORREO_INACTIVO = "inactivo4@prueba.test";
const CORREO_INEXISTENTE = "nadie@prueba.test";
const CORREO_LIMITE = "limite5@prueba.test";

let server, base, pool, dominiosAnterior;

// Cada petición llega desde una IP distinta (X-Forwarded-For, la app de prueba
// confía en el proxy). Así el límite por IP no interfiere: aquí se prueba el de correo.
let contadorIp = 0;

/** Petición JSON simple; devuelve { status, body, cookies } */
const post = (ruta, body, headers = {}) => new Promise((resolve, reject) => {
  const data = JSON.stringify(body);
  contadorIp += 1;
  const req = http.request(base + ruta, {
    method: "POST",
    headers: { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(data),
               "x-requested-with": "XMLHttpRequest",
               "X-Forwarded-For": `10.0.${Math.floor(contadorIp / 250)}.${contadorIp % 250 + 1}`, ...headers },
  }, (res) => {
    let txt = "";
    res.on("data", (c) => { txt += c; });
    res.on("end", () => {
      let json = null;
      try { json = JSON.parse(txt); } catch { /* sin cuerpo JSON */ }
      resolve({ status: res.statusCode, body: json, cookies: res.headers["set-cookie"] || [] });
    });
  });
  req.on("error", reject);
  req.end(data);
});

describe("inicio de sesión: seguridad", () => {
  before(async () => {
    await prepararBD();
    pool = (await import("../config/db.js")).default;
    dominiosAnterior = process.env.DOMINIOS_CORPORATIVOS;
    process.env.DOMINIOS_CORPORATIVOS = "prueba.test";

    const hash = await bcrypt.hash(PASSWORD, 4);
    await pool.query("UPDATE empleado SET password = ? WHERE id_empleado = 3", [hash]);
    await pool.query(
      `INSERT INTO empleado (id_empleado, nombre, ap_paterno, email, password, estatus, id_rol, id_departamento, id_sucursal)
       VALUES (4, 'Inactivo', 'Cuatro', ?, ?, 'Inactivo', 2, 2, 2),
              (5, 'Limite', 'Cinco', ?, ?, 'Activo', 2, 2, 2)`,
      [CORREO_INACTIVO, hash, CORREO_LIMITE, hash]);

    const { default: authRouter } = await import("../routes/auth-routes.js");
    const app = express();
    app.set("trust proxy", true);
    app.use(cookieParser());
    app.use(express.json());
    app.use("/api/auth", authRouter);
    server = app.listen(0, "127.0.0.1");
    await new Promise(r => server.once("listening", r));
    base = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    server?.close();
    if (dominiosAnterior === undefined) delete process.env.DOMINIOS_CORPORATIVOS;
    else process.env.DOMINIOS_CORPORATIVOS = dominiosAnterior;
    await cerrarBD();
  });

  test("un correo inexistente y una contraseña incorrecta responden igual", async () => {
    const noExiste = await post("/api/auth/login", { email: CORREO_INEXISTENTE, password: PASSWORD });
    const malaClave = await post("/api/auth/login", { email: CORREO_ACTIVO, password: "otra-clave-99" });
    assert.equal(noExiste.status, 401);
    assert.equal(malaClave.status, 401);
    assert.equal(noExiste.body.error, malaClave.body.error);
  });

  test("un usuario inactivo con contraseña incorrecta no se distingue de un correo inexistente", async () => {
    const inactivoMala = await post("/api/auth/login", { email: CORREO_INACTIVO, password: "otra-clave-99" });
    const noExiste = await post("/api/auth/login", { email: CORREO_INEXISTENTE, password: "otra-clave-99" });
    assert.equal(inactivoMala.status, 401);
    assert.equal(inactivoMala.body.error, noExiste.body.error);
  });

  test("con la contraseña correcta, un usuario inactivo recibe 403", async () => {
    const r = await post("/api/auth/login", { email: CORREO_INACTIVO, password: PASSWORD });
    assert.equal(r.status, 403);
  });

  test("el login correcto deja el JWT en cookie httpOnly y no lo devuelve en el cuerpo", async () => {
    const r = await post("/api/auth/login", { email: CORREO_ACTIVO, password: PASSWORD });
    assert.equal(r.status, 200);
    assert.equal(r.body.token, undefined, "el cuerpo no debe incluir el token");
    const cookie = r.cookies.find(c => c.startsWith("hd_sesion="));
    assert.ok(cookie, "debe emitir la cookie hd_sesion");
    assert.match(cookie, /HttpOnly/i);
    assert.match(cookie, /SameSite=Lax/i);
  });

  test("límite por correo: el sexto intento seguido contra la misma cuenta responde 429", async () => {
    for (let i = 0; i < 5; i++) {
      const r = await post("/api/auth/login", { email: CORREO_LIMITE, password: "mala-clave-" + i });
      assert.equal(r.status, 401, `intento ${i + 1} debe llegar a la validación`);
    }
    const sexto = await post("/api/auth/login", { email: CORREO_LIMITE, password: PASSWORD });
    assert.equal(sexto.status, 429);
    assert.ok(sexto.body.retry_after > 0);
  });
});

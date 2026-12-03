/**
 * evidencia-acceso.test.js — Las fotos de un ticket solo las ven el dueño y los administradores.
 */
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import path from "path";
import http from "http";
import jwt from "jsonwebtoken";
import express from "express";
import cookieParser from "cookie-parser";
import { prepararBD, cerrarBD } from "./_bd-prueba.js";

let pool, server, base, EVIDENCIAS_BASE, RUTA_EVIDENCIAS, verEvidencia;
const FOLIO = "ST-ACC-0001";
const firmar = (id_empleado, id_rol) => jwt.sign({ id_empleado, id_rol, ver: 0 }, process.env.JWT_SECRET, { expiresIn: "10m" });
const pedir = (ruta, headers = {}) => new Promise((resolve, reject) => {
  http.get(base + ruta, { headers }, (res) => { res.resume(); resolve(res.statusCode); }).on("error", reject);
});

describe("fotos de tickets: acceso", () => {
  before(async () => {
    await prepararBD();
    pool = (await import("../config/db.js")).default;
    ({ RUTA_EVIDENCIAS, verEvidencia } = await import("../middlewares/evidencia-acceso.js"));
    ({ EVIDENCIAS_BASE } = await import("../middlewares/upload-evidencias.js"));
    await pool.query(
      `INSERT INTO ticket (folio_ticket, titulo, descripcion, id_categoria, id_empleado, prioridad, estatus)
       VALUES (?, 'Acceso a fotos', 'prueba', 1, 3, 'Media', 'En proceso')`, [FOLIO]);
    const dir = path.join(EVIDENCIAS_BASE, FOLIO);
    fs.mkdirSync(path.join(dir, "min"), { recursive: true });
    fs.writeFileSync(path.join(dir, "01.jpg"), "foto");
    fs.writeFileSync(path.join(dir, "min", "01.jpg"), "miniatura");
    const app = express();
    app.use(cookieParser()); // igual que server.js: la cookie hd_sesion llega parseada
    app.get(RUTA_EVIDENCIAS, ...verEvidencia);
    server = app.listen(0, "127.0.0.1");
    await new Promise(r => server.once("listening", r));
    base = `http://127.0.0.1:${server.address().port}`;
  });
  after(async () => {
    server?.close();
    try { fs.rmSync(path.join(EVIDENCIAS_BASE, FOLIO), { recursive: true, force: true }); } catch { /* nada */ }
    await cerrarBD();
  });

  const RUTA = `/storage/Evidencias_Tickets/${FOLIO}/01.jpg`;
  const RUTA_MIN = `/storage/Evidencias_Tickets/${FOLIO}/min/01.jpg`;

  test("sin sesión: 401", async () => {
    assert.equal(await pedir(RUTA), 401);
    assert.equal(await pedir(RUTA_MIN), 401);
  });

  const conSesion = (t) => ({ Cookie: `hd_sesion=${t}` });

  test("el token en la URL (?t=) ya no sirve: 401", async () => {
    assert.equal(await pedir(`${RUTA}?t=${firmar(3, 2)}`), 401);
  });

  test("el dueño del ticket la ve (cookie o cabecera), también la miniatura", async () => {
    const t = firmar(3, 2);
    assert.equal(await pedir(RUTA, conSesion(t)), 200);
    assert.equal(await pedir(RUTA, { Authorization: `Bearer ${t}` }), 200);
    assert.equal(await pedir(RUTA_MIN, conSesion(t)), 200);
  });

  test("otro usuario recibe 403", async () => {
    assert.equal(await pedir(RUTA, conSesion(firmar(2, 2))), 403);
  });

  test("un administrador (técnico) la ve", async () => {
    assert.equal(await pedir(RUTA, conSesion(firmar(1, 1))), 200);
  });

  test("ticket que no existe: 404", async () => {
    assert.equal(await pedir(`/storage/Evidencias_Tickets/ST-NO-EXISTE/01.jpg`, conSesion(firmar(1, 1))), 404);
  });
});

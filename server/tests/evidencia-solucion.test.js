/**
 * evidencia-solucion.test.js — Foto de la solución que sube el técnico en un ticket.
 *
 * Solo un administrador (técnico) sube la foto de la solución; el dueño del
 * ticket puede verla; y las fotos del reporte y de la solución se listan por separado.
 */
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import path from "path";
import { prepararBD, cerrarBD, respuesta } from "./_bd-prueba.js";

let tickets, pool, EVIDENCIAS_BASE;
let idTicket;
const ADMIN = { id_empleado: 1, id_rol: 1 };
const DUENO = { id_empleado: 3, id_rol: 2 };

function subido(nombre = "foto.jpg") {
  const tmp = path.join(EVIDENCIAS_BASE, "_tmp_upload");
  fs.mkdirSync(tmp, { recursive: true });
  const ruta = path.join(tmp, `${Date.now()}-${Math.random().toString(16).slice(2)}-${nombre}`);
  fs.writeFileSync(ruta, "contenido de prueba");
  return { path: ruta, filename: path.basename(ruta), originalname: nombre, mimetype: "image/jpeg" };
}
async function subir(usuario, tipo) {
  const res = respuesta();
  await tickets.agregarImagenesTicket({
    usuario, params: { id_ticket: String(idTicket) }, query: tipo ? { tipo } : {}, body: {}, headers: {}, files: [subido()],
  }, res);
  return res;
}
async function listar(usuario, tipo) {
  const res = respuesta();
  await tickets.getImagenesTicket({ usuario, params: { id_ticket: String(idTicket) }, query: tipo ? { tipo } : {}, headers: {} }, res);
  return res.body;
}

describe("foto de la solución en el ticket", () => {
  before(async () => {
    await prepararBD();
    tickets = await import("../controllers/tickets-controller.js");
    pool    = (await import("../config/db.js")).default;
    ({ EVIDENCIAS_BASE } = await import("../middlewares/upload-evidencias.js"));
    const [r] = await pool.query(
      `INSERT INTO ticket (folio_ticket, titulo, descripcion, id_categoria, id_empleado, prioridad, estatus)
       VALUES ('ST-SOL-0001', 'Impresora sin tinta', 'No imprime', 1, 3, 'Media', 'En proceso')`);
    idTicket = r.insertId;
  });
  after(async () => {
    try { fs.rmSync(EVIDENCIAS_BASE, { recursive: true, force: true }); } catch { /* nada */ }
    await cerrarBD();
  });

  test("el dueño del ticket no puede subir la foto de la solución", async () => {
    const res = await subir(DUENO, "solucion");
    assert.equal(res.statusCode, 403, JSON.stringify(res.body));
  });

  test("un técnico (administrador) sube la foto de la solución", async () => {
    const res = await subir(ADMIN, "solucion");
    assert.equal(res.statusCode, 200, JSON.stringify(res.body));
    const [[fila]] = await pool.query(
      "SELECT tipo FROM ticket_evidencia WHERE id_ticket = ? ORDER BY id_evidencia DESC LIMIT 1", [idTicket]);
    assert.equal(fila.tipo, "solucion");
  });

  test("las fotos del reporte y las de la solución se listan por separado", async () => {
    const reporte = await subir(DUENO, "incidencia");
    assert.equal(reporte.statusCode, 200, JSON.stringify(reporte.body));
    const soluciones = await listar(DUENO, "solucion");
    const incidencias = await listar(DUENO, "incidencia");
    assert.equal(soluciones.length, 1);
    assert.equal(incidencias.length, 1);
    assert.notEqual(soluciones[0], incidencias[0]);
  });

  test("el dueño sí puede ver la foto de la solución", async () => {
    const soluciones = await listar(DUENO, "solucion");
    assert.equal(soluciones.length, 1);
  });
});

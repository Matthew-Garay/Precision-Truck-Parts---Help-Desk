/**
 * formalizacion-bd.test.js — Restricciones de la migración 017: fechas de alta
 * obligatorias e índice por fecha en el historial de accesos.
 */
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { prepararBD, cerrarBD } from "./_bd-prueba.js";

let pool;
const rechaza = (promesa) => assert.rejects(promesa, (e) => e.code === "ER_BAD_NULL_ERROR");

describe("formalización del esquema (017)", () => {
  before(async () => {
    await prepararBD();
    pool = (await import("../config/db.js")).default;
  });
  after(cerrarBD);

  test("un ticket no puede quedar sin fecha de alta", () =>
    rechaza(pool.query(
      "INSERT INTO ticket (folio_ticket, titulo, descripcion, fecha_subido, id_empleado, id_categoria) VALUES ('ST-X-1','t','d',NULL,3,1)")));

  test("una sesión no puede quedar sin fecha de entrada", () =>
    rechaza(pool.query("INSERT INTO historial_acceso (id_empleado, fecha_entrada) VALUES (3, NULL)")));

  test("un manual no puede quedar sin fecha de subida", () =>
    rechaza(pool.query("INSERT INTO documento (tipo, titulo, ruta_pdf, id_categoria, fecha_creacion) VALUES ('manual','m','m.pdf',1,NULL)")));

  test("el historial de accesos tiene índice por fecha de entrada", async () => {
    const [idx] = await pool.query(
      "SELECT 1 FROM information_schema.STATISTICS WHERE table_schema = DATABASE() AND table_name = 'historial_acceso' AND index_name = 'idx_acceso_fecha'");
    assert.equal(idx.length, 1);
  });
});

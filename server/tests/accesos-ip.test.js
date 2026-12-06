/**
 * accesos-ip.test.js — IP de cada inicio de sesión y accesos de hoy por hora.
 */
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { prepararBD, cerrarBD } from "./_bd-prueba.js";

let pool, Empleado, accesosHoy;
const idEmp = 3;

describe("IP en el historial de accesos", () => {
  before(async () => {
    await prepararBD();
    pool = (await import("../config/db.js")).default;
    Empleado = (await import("../services/empleado.js")).default;
    ({ accesosHoy } = await import("../services/monitorService.js"));
  });
  after(cerrarBD);

  test("registrarEntrada guarda la IP", async () => {
    const id = await Empleado.registrarEntrada(idEmp, "203.0.113.57");
    const [[r]] = await pool.query("SELECT ip FROM historial_acceso WHERE id_acceso = ?", [id]);
    assert.equal(r.ip, "203.0.113.57");
  });

  test("sin IP sigue funcionando", async () => {
    assert.ok(await Empleado.registrarEntrada(idEmp));
  });

  test("si la migración 016 aún no se aplicó (sin columna ip), el login sigue registrando", async () => {
    await pool.query("ALTER TABLE historial_acceso DROP COLUMN ip");
    try {
      assert.ok(await Empleado.registrarEntrada(idEmp, "203.0.113.57"));
    } finally {
      await pool.query("ALTER TABLE historial_acceso ADD COLUMN ip varchar(45) DEFAULT NULL");
    }
  });

  test("accesos de hoy: 24 horas y total", async () => {
    const a = await accesosHoy();
    assert.equal(a.por_hora.length, 24);
    assert.equal(a.total, a.por_hora.reduce((x, y) => x + y, 0));
    assert.ok(a.total >= 2);
  });
});

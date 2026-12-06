/**
 * monitor-detalle.test.js — Detalle del servidor para el monitor: respaldos,
 * MySQL a fondo, discos y archivos.
 */
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import os from "os";
import path from "path";
import { prepararBD, cerrarBD } from "./_bd-prueba.js";

let m;

describe("detalle del servidor (monitor)", () => {
  before(async () => {
    await prepararBD();
    m = await import("../services/monitorService.js");
  });
  after(cerrarBD);

  test("sin carpeta de respaldos → sin_respaldo, sin lanzar", async () => {
    const r = await m.evaluarRespaldo(path.join(os.tmpdir(), "no-existe-respaldos-xyz"));
    assert.equal(r.estado, "sin_respaldo");
    assert.equal(r.fecha, null);
  });

  test("toma el respaldo más reciente y lo marca atrasado a las 49 h", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "resp-"));
    fs.mkdirSync(path.join(dir, "respaldo_viejo"));
    fs.mkdirSync(path.join(dir, "respaldo_nuevo"));
    fs.writeFileSync(path.join(dir, "respaldo_nuevo", "base.sql"), "x".repeat(1024));
    const hace49h = new Date(Date.now() - 49 * 3600e3);
    fs.utimesSync(path.join(dir, "respaldo_viejo"), new Date(0), new Date(0));
    fs.utimesSync(path.join(dir, "respaldo_nuevo"), hace49h, hace49h);
    const r = await m.evaluarRespaldo(dir);
    assert.equal(r.estado, "atrasado");
    assert.equal(r.horas, 49);
    assert.equal(typeof r.mismo_disco, "boolean");
  });

  test("un respaldo de hace 2 h está al día", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "resp-"));
    fs.mkdirSync(path.join(dir, "respaldo_hoy"));
    const hace2h = new Date(Date.now() - 2 * 3600e3);
    fs.utimesSync(path.join(dir, "respaldo_hoy"), hace2h, hace2h);
    assert.equal((await m.evaluarRespaldo(dir)).estado, "ok");
  });

  test("MySQL: versión, máximo de conexiones y top 5 tablas", async () => {
    const x = await m.infoMysql();
    assert.match(x.version, /^\d+\.\d+/);
    assert.ok(x.max_conexiones > 0);
    assert.ok(x.top_tablas.length <= 5);
    assert.equal(typeof x.tablas, "number");
  });

  test("discos: al menos uno, sin unidades repetidas", async () => {
    const d = await m.discos();
    assert.ok(d.length >= 1);
    assert.equal(new Set(d.map(x => x.ruta)).size, d.length);
    assert.ok(d.some(x => x.es_datos));
  });

  test("archivos: desglose de storage y logs", async () => {
    const a = await m.desgloseStorage();
    assert.ok(Array.isArray(a));
    for (const c of a) assert.equal(typeof c.mb, "number");
    const l = await m.infoLogs();
    assert.equal(typeof l.archivos, "number");
  });
});

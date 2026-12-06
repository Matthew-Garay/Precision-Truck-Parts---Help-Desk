/**
 * historial.test.js — Historial en memoria del monitor (sin base de datos):
 * arreglo circular, promedios por bloques y lectura de CPU por núcleo.
 */
import { test, before } from "node:test";
import assert from "node:assert/strict";
import os from "os";

let crearHistorial, promediar, leerCpu;
before(async () => {
  process.env.NODE_ENV = "test";
  ({ crearHistorial, promediar, leerCpu } = await import("../services/historial.js"));
});

test("circular: conserva solo las últimas N en orden", () => {
  const h = crearHistorial(3);
  [1, 2, 3, 4].forEach(t => h.agregar({ t }));
  assert.deepEqual(h.todas().map(m => m.t), [2, 3, 4]);
});

test("promediar por bloques de 5 ignorando null", () => {
  const m = Array.from({ length: 10 }, (_, i) => ({ t: i, cpu_pct: i < 5 ? 10 : 20, p95_ms: i === 0 ? null : 50 }));
  const r = promediar(m, 5);
  assert.deepEqual(r.map(x => [x.t, x.cpu_pct, x.p95_ms]), [[4, 10, 50], [9, 20, 50]]);
});

test("un bloque con todo null queda en null", () => {
  assert.equal(promediar([{ t: 1, mysql_ms: null }, { t: 2, mysql_ms: null }], 5)[0].mysql_ms, null);
});

test("vacío y una sola muestra no fallan", () => {
  assert.deepEqual(promediar([], 5), []);
  assert.equal(promediar([{ t: 1, cpu_pct: 5 }], 5).length, 1);
});

test("leerCpu devuelve un porcentaje por núcleo", () => {
  leerCpu();
  const c = leerCpu();
  assert.equal(c.nucleos.length, os.cpus().length);
  for (const n of c.nucleos) assert.ok(n === null || (n >= 0 && n <= 100));
});

/**
 * monitor-alertas.test.js — Reglas de "Requiere atención" del monitor (sin BD).
 * Cada umbral se prueba justo en el borde.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { calcularAlertas, estadoGeneral } from "../services/monitor-alertas.js";

/** Estado sano; `cambios` reemplaza secciones completas. */
const ok = (cambios = {}) => ({
  servicios: [
    { clave: "base_datos", nombre: "Base de datos", estado: "ok", ms: 3, detalle: "" },
    { clave: "correo", nombre: "Correo (SMTP)", estado: "ok", ms: 120, detalle: "" },
  ],
  recursos: { ram: { usada_pct: 60 } },
  discos: [{ etiqueta: "C:", usado_pct: 50, libre_gb: 100 }],
  respaldo: { estado: "ok", horas: 3, mismo_disco: false },
  ultima: { loop_ms: 5 },
  fallidos_por_ip: new Map(),
  errores_5xx_hora: 0,
  ...cambios,
});
const unica = (e) => { const a = calcularAlertas(e); assert.equal(a.length, 1, JSON.stringify(a)); return a[0]; };

test("todo sano: sin alertas y Operativo", () => {
  assert.deepEqual(calcularAlertas(ok()), []);
  assert.deepEqual(estadoGeneral([]), { nivel: "Operativo", avisos: 0 });
});

test("disco: 84 % nada, 85 % aviso, 90 % crítico", () => {
  assert.deepEqual(calcularAlertas(ok({ discos: [{ etiqueta: "C:", usado_pct: 84, libre_gb: 40 }] })), []);
  assert.equal(unica(ok({ discos: [{ etiqueta: "C:", usado_pct: 85, libre_gb: 30 }] })).nivel, "aviso");
  const c = unica(ok({ discos: [{ etiqueta: "C:", usado_pct: 90, libre_gb: 20 }] }));
  assert.equal(c.nivel, "critico");
  assert.match(c.detalle, /20 GB/);
});

test("RAM: 89 % nada, 90 % aviso", () => {
  assert.deepEqual(calcularAlertas(ok({ recursos: { ram: { usada_pct: 89 } } })), []);
  assert.equal(unica(ok({ recursos: { ram: { usada_pct: 90 } } })).nivel, "aviso");
});

test("respaldo: sin respaldo crítico; atrasado aviso; mismo disco aviso", () => {
  const s = unica(ok({ respaldo: { estado: "sin_respaldo", horas: null, mismo_disco: false } }));
  assert.deepEqual([s.nivel, s.titulo], ["critico", "No hay respaldos"]);
  assert.equal(unica(ok({ respaldo: { estado: "atrasado", horas: 144, mismo_disco: false } })).nivel, "aviso");
  assert.equal(unica(ok({ respaldo: { estado: "ok", horas: 2, mismo_disco: true } })).nivel, "aviso");
});

test("respaldo atrasado y en el mismo disco es una sola alerta que dice ambas cosas", () => {
  const a = unica(ok({ respaldo: { estado: "atrasado", horas: 144, mismo_disco: true } }));
  assert.match(a.detalle, /6 días/);
  assert.match(a.detalle, /mismo disco/);
});

test("correo a 500 ms nada; a 501 ms aviso", () => {
  const con = (ms) => ok({ servicios: [{ clave: "correo", nombre: "Correo (SMTP)", estado: "ok", ms, detalle: "" }] });
  assert.deepEqual(calcularAlertas(con(500)), []);
  assert.equal(unica(con(501)).nivel, "aviso");
});

test("3 fallidos de la misma IP avisan e incluyen la IP", () => {
  assert.deepEqual(calcularAlertas(ok({ fallidos_por_ip: new Map([["203.0.113.91", 2]]) })), []);
  const a = unica(ok({ fallidos_por_ip: new Map([["203.0.113.91", 3]]) }));
  assert.equal(a.nivel, "aviso");
  assert.match(a.detalle, /203\.0\.113\.91/);
});

test("errores 5xx en la última hora avisan", () => {
  assert.equal(unica(ok({ errores_5xx_hora: 1 })).nivel, "aviso");
});

test("event loop: 100 ms nada, 101 ms aviso", () => {
  assert.deepEqual(calcularAlertas(ok({ ultima: { loop_ms: 100 } })), []);
  assert.equal(unica(ok({ ultima: { loop_ms: 101 } })).nivel, "aviso");
});

test("servicio en error es crítico; desactivado no alerta", () => {
  const e = ok({ servicios: [{ clave: "base_datos", nombre: "Base de datos", estado: "error", ms: 5000, detalle: "sin respuesta en 5 s" }] });
  const a = unica(e);
  assert.equal(a.nivel, "critico");
  assert.equal(estadoGeneral([a]).nivel, "Crítico");
  assert.deepEqual(calcularAlertas(ok({ servicios: [{ clave: "zoho", nombre: "Zoho", estado: "desactivado", ms: 0, detalle: "" }] })), []);
});

test("críticas antes que avisos y estado Con avisos", () => {
  const a = calcularAlertas(ok({ recursos: { ram: { usada_pct: 95 } }, respaldo: { estado: "sin_respaldo", horas: null, mismo_disco: false } }));
  assert.deepEqual(a.map(x => x.nivel), ["critico", "aviso"]);
  assert.deepEqual(estadoGeneral([a[1]]), { nivel: "Con avisos", avisos: 1 });
});

test("secciones con error o ausentes no rompen el cálculo", () => {
  assert.deepEqual(calcularAlertas({ recursos: { error: "x" }, discos: { error: "x" }, respaldo: { error: "x" } }), []);
});

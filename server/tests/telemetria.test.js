/**
 * telemetria.test.js — Telemetría en memoria del monitor (sin base de datos):
 * rutas de la API, minuto actual, seguridad, intentos fallidos y actividad.
 */
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import {
  _reiniciarTelemetria, registrarPeticion, percentil, metricasRutas, tomarMinuto,
  metricasSeguridad, enmascararCorreo, registrarLoginFallido, loginsFallidos,
  fallidosPorIp, registrarActividad, actividadDe, metricasHttp,
} from "../services/telemetria.js";

beforeEach(() => _reiniciarTelemetria());

test("percentil 95 de 1..100 es 95; vacío es null", () => {
  assert.equal(percentil(Array.from({ length: 100 }, (_, i) => i + 1), 95), 95);
  assert.equal(percentil([], 95), null);
});

test("rutas: cuenta llamadas, errores y p95; 404 sin ruta va a '(sin ruta)'", () => {
  for (let i = 0; i < 10; i++) registrarPeticion(200, 10 + i, { ruta: "GET /api/tickets/:id_ticket", ip: "1.1.1.1" });
  registrarPeticion(500, 900, { ruta: "GET /api/tickets/:id_ticket" });
  registrarPeticion(404, 2, { ip: "2.2.2.2" });
  const [r] = metricasRutas("uso");
  assert.deepEqual([r.ruta, r.llamadas, r.errores], ["GET /api/tickets/:id_ticket", 11, 1]);
  assert.ok(metricasRutas("uso").some(x => x.ruta === "(sin ruta)"));
  assert.equal(metricasRutas("lentas")[0].ruta, "GET /api/tickets/:id_ticket");
});

test("no guarda más de 200 rutas", () => {
  for (let i = 0; i < 250; i++) registrarPeticion(200, 1, { ruta: `GET /r${i}` });
  assert.ok(metricasRutas("uso", 1000).length <= 201); // 200 + "(otras)"
});

test("tomarMinuto devuelve lo acumulado (con 5xx aparte) y reinicia", () => {
  registrarPeticion(200, 10); registrarPeticion(503, 30); registrarPeticion(404, 5);
  assert.deepEqual(tomarMinuto(), { peticiones: 3, errores: 2, errores_5xx: 1, p95_ms: 30 });
  assert.deepEqual(tomarMinuto(), { peticiones: 0, errores: 0, errores_5xx: 0, p95_ms: null });
});

test("pico por minuto queda en metricasHttp", () => {
  registrarPeticion(200, 1); registrarPeticion(200, 1); tomarMinuto();
  registrarPeticion(200, 1); tomarMinuto();
  assert.equal(metricasHttp().pico_min.valor, 2);
  assert.equal(metricasHttp().peticiones_hoy, 3);
});

test("429 e IPs distintas del día", () => {
  registrarPeticion(429, 1, { ip: "9.9.9.9" }); registrarPeticion(200, 1, { ip: "9.9.9.9" }); registrarPeticion(200, 1, { ip: "8.8.8.8" });
  assert.deepEqual(metricasSeguridad(), { bloqueos_429_hoy: 1, ips_distintas_hoy: 2 });
});

test("correo enmascarado", () => {
  assert.equal(enmascararCorreo("nombre.apellido@ejemplo.mx"), "n•••@ejemplo.mx");
  assert.equal(enmascararCorreo("sin-arroba"), "•••");
});

test("fallidos: agrupa por ip+correo y cuenta por IP en 15 min", () => {
  for (let i = 0; i < 3; i++) registrarLoginFallido("203.0.113.91", "usuario@ejemplo.mx");
  const f = loginsFallidos();
  assert.equal(f.hoy, 3);
  assert.deepEqual([f.recientes[0].ip, f.recientes[0].correo, f.recientes[0].intentos], ["203.0.113.91", "u•••@ejemplo.mx", 3]);
  assert.equal(fallidosPorIp().get("203.0.113.91"), 3);
});

test("actividad por empleado", () => {
  registrarActividad(7, "203.0.113.57");
  assert.equal(actividadDe(7).ip, "203.0.113.57");
  assert.equal(actividadDe(8), null);
});

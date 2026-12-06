/**
 * conectados.test.js — "Conectados ahora" del monitor (sin base de datos):
 * navegador y sistema del user-agent, IP real del socket y agrupar pestañas.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { leerAgente, ipDeSocket, agruparSockets } from "../utils/agente.js";

test("agente Chrome en Windows y Safari en iPhone", () => {
  assert.deepEqual(leerAgente("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"),
    { navegador: "Chrome 131", sistema: "Windows", movil: false });
  const iphone = leerAgente("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1");
  assert.deepEqual(iphone, { navegador: "Safari 17", sistema: "iPhone", movil: true });
  assert.deepEqual(leerAgente(""), { navegador: "Otro", sistema: "Otro", movil: false });
});

test("Edge no se confunde con Chrome; Android es móvil", () => {
  assert.equal(leerAgente("Mozilla/5.0 (Windows NT 10.0) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0").navegador, "Edge 131");
  const a = leerAgente("Mozilla/5.0 (Linux; Android 14; SM-A546E) AppleWebKit/537.36 Chrome/130.0.0.0 Mobile Safari/537.36");
  assert.deepEqual([a.navegador, a.sistema, a.movil], ["Chrome 130", "Android", true]);
});

test("IP: quita ::ffff: y solo confía en X-Forwarded-For desde loopback", () => {
  assert.equal(ipDeSocket({ handshake: { address: "::ffff:203.0.113.40", headers: {} } }), "203.0.113.40");
  assert.equal(ipDeSocket({ handshake: { address: "127.0.0.1", headers: { "x-forwarded-for": "203.0.113.57, 10.0.0.1" } } }), "203.0.113.57");
  assert.equal(ipDeSocket({ handshake: { address: "::1", headers: { "x-forwarded-for": "203.0.113.58" } } }), "203.0.113.58");
  assert.equal(ipDeSocket({ handshake: { address: "203.0.113.9", headers: { "x-forwarded-for": "1.2.3.4" } } }), "203.0.113.9");
});

test("una persona con 3 pestañas en 2 equipos es una fila", () => {
  const s = (id, ip, time) => ({ data: { usuario: { id_empleado: id } }, handshake: { address: ip, headers: { "user-agent": "" }, time } });
  const r = agruparSockets([
    s(1, "10.0.0.1", "2026-12-04T08:00:00Z"), s(1, "10.0.0.1", "2026-12-04T09:00:00Z"),
    s(1, "10.0.0.2", "2026-12-04T07:00:00Z"), s(2, "10.0.0.3", "2026-12-04T10:00:00Z"),
  ]);
  const p = r.find(x => x.id_empleado === 1);
  assert.deepEqual([r.length, p.pestanas, [...p.ips].sort(), p.desde], [2, 3, ["10.0.0.1", "10.0.0.2"], "2026-12-04T07:00:00Z"]);
});

test("sockets sin usuario se ignoran", () => {
  assert.deepEqual(agruparSockets([{ data: {}, handshake: { address: "1.1.1.1", headers: {} } }]), []);
});

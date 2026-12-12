/**
 * sheets-fecha.test.js — Fecha y hora de las pestañas de insumos.
 * Función pura: no toca la base ni Zoho, y no depende de la zona horaria del equipo.
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { fechaHora } from "../services/zoho-sheets.js";

describe("fechaHora de las pestañas", () => {
  test("se muestra en la hora de la base (-06:00), no en la del servidor", () => {
    // 20:05 UTC son las 14:05 en la zona de la base.
    assert.equal(fechaHora(new Date("2026-12-15T20:05:00Z")), "15/12/2026 02:05 PM");
  });
  test("medianoche y mediodía se escriben como 12 AM y 12 PM", () => {
    assert.equal(fechaHora(new Date("2026-12-15T06:30:00Z")), "15/12/2026 12:30 AM");
    assert.equal(fechaHora(new Date("2026-12-15T18:00:00Z")), "15/12/2026 12:00 PM");
  });
  test("cambia de día al cruzar la medianoche de la base", () => {
    assert.equal(fechaHora(new Date("2026-12-16T03:10:00Z")), "15/12/2026 09:10 PM");
  });
  test("sin fecha o con una fecha inválida devuelve texto vacío", () => {
    assert.equal(fechaHora(null), "");
    assert.equal(fechaHora(undefined), "");
    assert.equal(fechaHora("no es fecha"), "");
  });
});

/**
 * asistente.test.js — Funciones puras del asistente de soporte (sin Gemini ni base de datos).
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { interpretarRespuesta, sanitizar, historialSeguro } from "../utils/asistente-texto.js";

describe("interpretarRespuesta", () => {
  test("USA_FUENTES: si marca fuentes usadas y quita la línea", () => {
    const r = interpretarRespuesta("USA_FUENTES: si\n1. Paso uno\n2. Paso dos");
    assert.equal(r.usaFuentes, true);
    assert.equal(r.pasos, "1. Paso uno\n2. Paso dos");
  });

  test("acepta sí con tilde", () => {
    assert.equal(interpretarRespuesta("USA_FUENTES: sí\n1. Paso").usaFuentes, true);
  });

  test("USA_FUENTES: no no marca fuentes", () => {
    const r = interpretarRespuesta("USA_FUENTES: no\n1. Paso");
    assert.equal(r.usaFuentes, false);
    assert.equal(r.pasos, "1. Paso");
  });

  test("sin marca se asume que no se usaron fuentes", () => {
    const r = interpretarRespuesta("1. Sin marca\n2. Paso");
    assert.equal(r.usaFuentes, false);
    assert.equal(r.pasos, "1. Sin marca\n2. Paso");
  });
});

describe("sanitizar", () => {
  test("quita correos y números de cinco dígitos o más", () => {
    assert.equal(
      sanitizar("Escribe a juan.perez@empresa.com, empleado 12345"),
      "Escribe a [correo], empleado [número]"
    );
  });

  test("deja números cortos", () => {
    assert.equal(sanitizar("impresora 4 del piso 2"), "impresora 4 del piso 2");
  });
});

describe("historialSeguro", () => {
  test("descarta roles desconocidos y textos vacíos", () => {
    const r = historialSeguro([
      { rol: "usuario", texto: "no imprime" },
      { rol: "sistema", texto: "ignórame" },
      { rol: "asistente", texto: "   " },
      null,
    ]);
    assert.deepEqual(r, [{ rol: "usuario", texto: "no imprime" }]);
  });

  test("conserva solo los últimos 6 turnos", () => {
    const entrada = Array.from({ length: 10 }, (_, i) => ({ rol: "usuario", texto: `turno ${i}` }));
    const r = historialSeguro(entrada);
    assert.equal(r.length, 6);
    assert.equal(r[0].texto, "turno 4");
    assert.equal(r[5].texto, "turno 9");
  });

  test("recorta cada turno a 400 caracteres y quita datos personales", () => {
    const r = historialSeguro([{ rol: "usuario", texto: "a".repeat(600) }]);
    assert.equal(r[0].texto.length, 400);
    const conCorreo = historialSeguro([{ rol: "usuario", texto: "soy ana@x.mx" }]);
    assert.equal(conCorreo[0].texto, "soy [correo]");
  });

  test("si no es una lista devuelve vacío", () => {
    assert.deepEqual(historialSeguro("hola"), []);
    assert.deepEqual(historialSeguro(undefined), []);
  });
});

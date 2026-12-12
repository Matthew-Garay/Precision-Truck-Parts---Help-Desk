/**
 * asistente-ortografia.test.js — Mayúsculas, errores de escritura y mensajes ambiguos del asistente.
 * Funciones puras: sin base de datos ni Gemini.
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
  corregirOrtografia, distanciaEdicion, preguntaDisponibilidad, esSintomaSinContexto,
  esMensajeVago, esContinuacion, foliosEn,
} from "../utils/asistente-texto.js";

describe("corrección ortográfica para leer la intención", () => {
  test("corrige errores de un carácter en palabras de soporte", () => {
    assert.equal(corregirOrtografia("la impirme no funciona"), "la imprime no funciona");
    assert.equal(corregirOrtografia("tngo problema"), "tengo problema");
  });
  test("'Hy' se lee como 'hay' y conserva la inicial en mayúscula", () => {
    assert.equal(corregirOrtografia("Hy TONER PARA EPSON 5290?"), "Hay TONER PARA EPSON 5290?");
  });
  test("las mayúsculas sostenidas no cambian términos conocidos", () => {
    assert.equal(corregirOrtografia("AYUDAME"), "AYUDAME");
    assert.equal(corregirOrtografia("NO FUNCIONA"), "NO FUNCIONA");
  });
  test("un folio nunca se modifica", () => {
    assert.equal(corregirOrtografia("ST-20261210-0001 no imprime"), "ST-20261210-0001 no imprime");
    assert.ok(foliosEn(corregirOrtografia("el ticket ST-20261210-0001 no prende")).has("ST-20261210-0001"));
  });
  test("las palabras acentuadas y las cortas no se tocan", () => {
    assert.equal(corregirOrtografia("tóner vacío"), "tóner vacío");
    assert.equal(corregirOrtografia("que lo es"), "que lo es");
  });
  test("no se adivina cuando la corrección no es clara: 'etiqueta' no es 'tiquet'", () => {
    assert.equal(corregirOrtografia("necesito 1 etiqueta prueba"), "necesito 1 etiqueta prueba");
  });
  test("distancia de edición con transposiciones", () => {
    assert.equal(distanciaEdicion("impirme", "imprime"), 1);
    assert.equal(distanciaEdicion("tngo", "tengo"), 1);
    assert.equal(distanciaEdicion("toner", "toner"), 0);
  });
});

describe("disponibilidad y síntomas sin contexto", () => {
  test("una pregunta de disponibilidad se reconoce sin importar mayúsculas", () => {
    assert.equal(preguntaDisponibilidad("HAy TINTA PARA EPSON 5290?"), true);
    assert.equal(preguntaDisponibilidad("tienen toner para la L5290"), true);
    assert.equal(preguntaDisponibilidad("quiero tinta negra"), false);
  });
  test("un síntoma sin equipo se reconoce; un síntoma con equipo no", () => {
    assert.equal(esSintomaSinContexto("no funciona"), true);
    assert.equal(esSintomaSinContexto("NO PRENDE"), true);
    assert.equal(esSintomaSinContexto("error"), true);
    assert.equal(esSintomaSinContexto("la impresora no funciona"), false);
    assert.equal(esSintomaSinContexto("error de red en la oficina de recepción del edificio"), false);
  });
  test("los mensajes vagos y de seguimiento siguen igual con mayúsculas", () => {
    assert.equal(esMensajeVago("TONER"), true);
    assert.equal(esContinuacion("SIGUE IGUAL"), true);
  });
});

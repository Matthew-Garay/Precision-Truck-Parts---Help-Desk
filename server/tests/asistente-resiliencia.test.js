/**
 * asistente-resiliencia.test.js — Piezas del asistente que no pasan por la ruta: limpieza del texto,
 * cuota por persona, respuestas bloqueadas o cortadas por Gemini, y contactos de Soporte desde la
 * configuración. Gemini se simula; no se hace ninguna llamada a la red.
 */
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import os from "os";
import path from "path";
import { cerrarBD } from "./_bd-prueba.js";
import { sanitizar, dentroDeLimite, usosActivos } from "../utils/asistente-texto.js";
import { validarContactos, leerContactos, textoContactos } from "../services/contactos-soporte.js";

const HORA = 60 * 60 * 1000;
const originalFetch = globalThis.fetch;
let llamarGemini, llamarGeminiConHerramientas;

/** Gemini responde siempre con este cuerpo. */
function respuestaGemini(cuerpo) {
  globalThis.fetch = async () => new Response(JSON.stringify(cuerpo), {
    status: 200, headers: { "content-type": "application/json" },
  });
}

describe("limpieza del texto del asistente", () => {
  test("un folio del sistema se conserva completo", () => {
    assert.equal(sanitizar("Mi ticket ST-20261210-0001 sigue igual"), "Mi ticket ST-20261210-0001 sigue igual");
  });

  test("los números largos se ocultan y los cortos se conservan", () => {
    assert.equal(sanitizar("Serie 1234567 de la impresora 42"), "Serie [número] de la impresora 42");
  });

  test("quita caracteres de control y de formato invisible", () => {
    assert.equal(sanitizar("\u0007Hola\u0000 mundo​!"), "Hola mundo!");
  });

  test("los correos se reemplazan por una marca", () => {
    assert.equal(sanitizar("escribe a ana@ejemplo.com por favor"), "escribe a [correo] por favor");
  });
});

describe("cuota por persona", () => {
  test("permite 20 consultas por hora y bloquea la 21.ª", () => {
    const id = 880001;
    const t0 = 1_000_000_000_000;
    for (let i = 0; i < 20; i++) assert.equal(dentroDeLimite(id, t0 + i), true);
    assert.equal(dentroDeLimite(id, t0 + 20), false);
  });

  test("la cuenta vuelve a empezar al pasar la hora", () => {
    const id = 880002;
    const t0 = 1_100_000_000_000;
    for (let i = 0; i < 20; i++) dentroDeLimite(id, t0 + i);
    assert.equal(dentroDeLimite(id, t0 + 20), false);
    assert.equal(dentroDeLimite(id, t0 + HORA + 1), true);
  });

  test("los registros vencidos de otras personas se borran", () => {
    const t0 = 1_200_000_000_000;
    dentroDeLimite(880003, t0);
    assert.equal(usosActivos(), 1);
    // Pasada una hora, la siguiente consulta limpia el registro vencido de 880003.
    dentroDeLimite(880004, t0 + HORA + 1);
    assert.equal(usosActivos(), 1);
  });
});

describe("respuestas de Gemini bloqueadas o cortadas", () => {
  before(async () => {
    process.env.GEMINI_API_KEY = "clave-de-prueba";
    ({ llamarGemini, llamarGeminiConHerramientas } = await import("../services/asistente.js"));
  });

  after(async () => {
    globalThis.fetch = originalFetch;
    await cerrarBD();
  });

  test("contenido bloqueado por seguridad responde 422 con un mensaje sin el motivo técnico", async () => {
    respuestaGemini({ candidates: [{ finishReason: "SAFETY", content: { role: "model", parts: [] } }] });
    await assert.rejects(() => llamarGemini("hola"), (e) => {
      assert.equal(e.codigo, 422);
      assert.doesNotMatch(e.message, /SAFETY/);
      return true;
    });
  });

  test("un bloqueo del aviso (promptFeedback) también responde 422", async () => {
    respuestaGemini({ promptFeedback: { blockReason: "OTHER" } });
    await assert.rejects(() => llamarGemini("hola"), (e) => e.codigo === 422);
  });

  test("una respuesta cortada por longitud devuelve el texto y marca truncado", async () => {
    respuestaGemini({ candidates: [{ finishReason: "MAX_TOKENS", content: { role: "model", parts: [{ text: "Paso 1: abre la tapa" }] } }] });
    const r = await llamarGeminiConHerramientas("¿cómo lo abro?", {});
    assert.equal(r.texto, "Paso 1: abre la tapa");
    assert.equal(r.truncado, true);
  });

  test("una respuesta completa no marca truncado", async () => {
    respuestaGemini({ candidates: [{ finishReason: "STOP", content: { role: "model", parts: [{ text: "Listo" }] } }] });
    const r = await llamarGeminiConHerramientas("hola", {});
    assert.equal(r.truncado, false);
  });
});

describe("contactos de Soporte", () => {
  let carpeta;

  before(() => {
    carpeta = fs.mkdtempSync(path.join(os.tmpdir(), "contactos-prueba-"));
  });

  after(() => {
    fs.rmSync(carpeta, { recursive: true, force: true });
  });

  test("valida nombre y correo, y descarta lo que no cumple", () => {
    const lista = validarContactos({ contactos: [
      { nombre: "Persona Uno", correo: "uno@ejemplo.com" },
      { nombre: "Persona <b>Dos</b>", correo: "dos@ejemplo.com" },
      { nombre: "Persona Tres", correo: "no es un correo" },
      null,
      { nombre: 5, correo: "x@ejemplo.com" },
    ] });
    assert.deepEqual(lista, [{ nombre: "Persona Uno", correo: "uno@ejemplo.com" }]);
  });

  test("como mucho se toman cinco contactos", () => {
    const nombres = ["Ana", "Beto", "Carla", "Dani", "Elena", "Fer", "Gina"];
    const muchos = nombres.map((n) => ({ nombre: `Persona ${n}`, correo: `${n.toLowerCase()}@ejemplo.com` }));
    assert.equal(validarContactos({ contactos: muchos }).length, 5);
  });

  test("lee el archivo de configuración; sin archivo o con formato inválido devuelve lista vacía", () => {
    const ruta = path.join(carpeta, "contactos.json");
    fs.writeFileSync(ruta, JSON.stringify({ contactos: [{ nombre: "Persona Uno", correo: "uno@ejemplo.com" }] }), "utf8");
    assert.deepEqual(leerContactos(ruta), [{ nombre: "Persona Uno", correo: "uno@ejemplo.com" }]);

    assert.deepEqual(leerContactos(path.join(carpeta, "no-existe.json")), []);

    const rota = path.join(carpeta, "rota.json");
    fs.writeFileSync(rota, "{ no es json", "utf8");
    assert.deepEqual(leerContactos(rota), []);
  });

  test("el texto para las frases une los contactos y cae en el equipo sin contactos", () => {
    assert.equal(textoContactos([]), "el equipo de Soporte");
    assert.equal(textoContactos([{ nombre: "A", correo: "a@ejemplo.com" }]), "A (a@ejemplo.com)");
    assert.equal(
      textoContactos([{ nombre: "A", correo: "a@ejemplo.com" }, { nombre: "B", correo: "b@ejemplo.com" }]),
      "A (a@ejemplo.com) o B (b@ejemplo.com)");
    assert.equal(
      textoContactos([{ nombre: "A", correo: "a@ejemplo.com" }, { nombre: "B", correo: "b@ejemplo.com" }, { nombre: "C", correo: "c@ejemplo.com" }]),
      "A (a@ejemplo.com), B (b@ejemplo.com) o C (c@ejemplo.com)");
  });
});

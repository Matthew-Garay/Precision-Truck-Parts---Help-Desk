/**
 * sheets-actualizar.test.js — Corrección de filas en Zoho Sheets (inventario).
 * Usa un fetch simulado: no toca la hoja real.
 */
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";

const fetchReal = globalThis.fetch;
let peticiones;
const responder = (cuerpo, status = 200) => {
  globalThis.fetch = async (url, opts) => {
    peticiones.push({ url: String(url), opts });
    return new Response(JSON.stringify(cuerpo), { status, headers: { "Content-Type": "application/json" } });
  };
};

describe("actualizarFila (endpoint /updaterecords)", () => {
  let actualizarFila;
  before(async () => {
    process.env.ZOHO_SHEETS_DOC_ID = "doc-prueba";
    ({ actualizarFila } = await import("../services/zoho-sheets.js"));
    peticiones = [];
  });
  after(() => { globalThis.fetch = fetchReal; });

  test("envía el criterio por ID y los datos nuevos al endpoint de actualización", async () => {
    responder({ status: "success", no_of_affected_rows: 1 });
    const n = await actualizarFila("tok", "Inventario de insumos", { columna: "ID", valor: 7, datos: { Nombre: "Tóner nuevo" } });
    assert.equal(n, 1);
    const p = peticiones.at(-1);
    assert.equal(p.url, "https://sheet.zoho.com/api/v2/updaterecords");
    assert.equal(p.opts.method, "POST");
    assert.equal(p.opts.headers.Authorization, "Zoho-oauthtoken tok");
    const cuerpo = new URLSearchParams(p.opts.body);
    assert.equal(cuerpo.get("resource_id"), "doc-prueba");
    assert.equal(cuerpo.get("worksheet_name"), "Inventario de insumos");
    assert.deepEqual(JSON.parse(cuerpo.get("criteria_json")), [{ key: "ID", operator: "EQUALS", matcher: "7", type: "String" }]);
    assert.equal(cuerpo.get("first_match_only"), "true");
    assert.deepEqual(JSON.parse(cuerpo.get("data")), { Nombre: "Tóner nuevo" });
  });

  test("sin coincidencia devuelve 0", async () => {
    responder({ status: "success", no_of_affected_rows: 0 });
    assert.equal(await actualizarFila("tok", "Inventario de insumos", { columna: "ID", valor: 999, datos: {} }), 0);
  });

  test("un error de Zoho se lanza con su mensaje", async () => {
    responder({ status: "failure", error_message: "no such column" }, 400);
    await assert.rejects(() => actualizarFila("tok", "Inventario de insumos", { columna: "ID", valor: 1, datos: {} }), /no such column/);
  });
});

describe("datosDeActualizacion", () => {
  test("no reescribe ni el ID ni la Etiqueta que captura la hoja a mano", async () => {
    process.env.NODE_ENV = "test";
    const { datosDeActualizacion } = await import("../services/sheets-inventario.js");
    const fila = { ID: "7", Nombre: "Tóner", Etiqueta: "estante B", Existencias: "3" };
    assert.deepEqual(datosDeActualizacion(fila), { Nombre: "Tóner", Existencias: "3" });
  });
});

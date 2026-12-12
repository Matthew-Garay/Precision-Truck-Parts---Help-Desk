/**
 * sheets-fotos.test.js — Foto del insumo dentro de la celda en las pestañas de Zoho Sheets, relleno
 * de filas que ya existían y endpoint público de la imagen. Zoho se simula con fetch; la base es la de pruebas.
 */
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import path from "path";
import { prepararBD, cerrarBD } from "./_bd-prueba.js";

const fetchReal = globalThis.fetch;
const BASE = "https://app-prueba.test";
const TOKEN_URL = "https://accounts.zoho.com/oauth/v2/token";
const HOJA_INVENTARIO = "Inventario de insumos";

let hojas = {};

const json = (cuerpo, status = 200) =>
  new Response(JSON.stringify(cuerpo), { status, headers: { "Content-Type": "application/json" } });

/** Zoho simulado: token, actualización por criterio y lectura de pestañas. */
function zohoFalso(url, opts) {
  const u = String(url);
  if (u === TOKEN_URL) return json({ access_token: "tok" });
  if (u.endsWith("/updaterecords")) {
    const cuerpo = new URLSearchParams(opts.body);
    const hoja = cuerpo.get("worksheet_name");
    const [criterio] = JSON.parse(cuerpo.get("criteria_json"));
    const datos = JSON.parse(cuerpo.get("data"));
    const filas = (hojas[hoja] ?? []).filter((r) => String(r[criterio.key]) === criterio.matcher);
    filas.forEach((f) => Object.assign(f, datos));
    return json({ status: "success", no_of_affected_rows: filas.length });
  }
  const params = new URL(u).searchParams;
  const hoja = params.get("worksheet_name");
  if (params.get("method") === "worksheet.records.fetch") return json({ records: hojas[hoja] ?? [] });
  if (params.get("method") === "worksheet.records.add") {
    const filas = JSON.parse(new URLSearchParams(opts.body).get("json_data"));
    (hojas[hoja] ??= []).push(...filas);
    return json({ status: "success" });
  }
  return json({ status: "failure", error_message: "método no simulado" }, 400);
}

/** Respuesta falsa de Express para llamar al controlador directamente. */
function respuestaFalsa() {
  return {
    codigo: 200, enviado: null, fin: false, cabeceras: {}, headersSent: false,
    status(c) { this.codigo = c; return this; },
    end() { this.fin = true; return this; },
    setHeader(k, v) { this.cabeceras[k] = v; },
    sendFile(ruta, cb) { this.enviado = ruta; cb?.(null); },
  };
}

describe("fórmula de la foto (funciones puras)", () => {
  test("apunta al endpoint por ID del insumo", async () => {
    const { formulaFoto } = await import("../services/sheets-inventario.js");
    assert.equal(formulaFoto(7, true, BASE), `=IMAGE("${BASE}/api/insumos/7/imagen")`);
  });

  test("queda vacía si no hay foto o no hay URL pública", async () => {
    const { formulaFoto } = await import("../services/sheets-inventario.js");
    assert.equal(formulaFoto(7, false, BASE), "");
    assert.equal(formulaFoto(7, true, ""), "");
  });

  test("cada fila tiene exactamente las columnas de su pestaña, incluida Foto", async () => {
    const s = await import("../services/sheets-inventario.js");
    const insumo = { id_insumo: 2, nombre: "Tóner", stock: 1, imagen_url: "/storage/Insumos/a.webp" };
    const mov = { id_movimiento: 5, id_insumo: 2, nombre: "Tóner", imagen_url: "/storage/Insumos/a.webp" };
    const claves = (f) => Object.keys(f).sort().join("|");
    const esperado = (enc) => [...enc].sort().join("|");

    assert.equal(s.ENCABEZADOS.at(-1), "Foto");
    assert.equal(claves(s.aFila(insumo, BASE)), esperado(s.ENCABEZADOS));
    assert.equal(claves(s.aFilaEntrada(mov, BASE)), esperado(s.ENCABEZADOS_ENTRADAS));
    assert.equal(claves(s.aFilaSalida(mov, BASE)), esperado(s.ENCABEZADOS_SALIDAS));
    assert.equal(claves(s.aFilaCuadre({ ...insumo, entradas: 0, salidas: 0, ajustes: 0 }, BASE)), esperado(s.ENCABEZADOS_CUADRE));
    assert.equal(s.aFilaCuadre({ ...insumo, entradas: 0, salidas: 0, ajustes: 0 }, BASE).Foto, `=IMAGE("${BASE}/api/insumos/2/imagen")`);
  });
});

describe("fotos en la base de pruebas", () => {
  let pool, s, idMovimiento;

  before(async () => {
    process.env.APP_URL = BASE;
    process.env.ZOHO_SHEETS_DOC_ID = "doc-prueba";
    process.env.ZOHO_SHEETS_CLIENT_ID = "cid";
    process.env.ZOHO_SHEETS_CLIENT_SECRET = "secreto";
    process.env.ZOHO_SHEETS_REFRESH_TOKEN = "refresco";
    await prepararBD();
    ({ default: pool } = await import("../config/db.js"));
    s = await import("../services/sheets-inventario.js");

    // Solo el insumo 2 tiene foto. Un movimiento de entrada suyo ya estaba copiado en la pestaña, sin foto.
    await pool.query("UPDATE insumo SET imagen_url = '/storage/Insumos/prueba-foto.webp' WHERE id_insumo = 2");
    const [mov] = await pool.query(`INSERT INTO movimiento_inventario (id_insumo, tipo, cantidad, stock_anterior, stock_nuevo, id_empleado, motivo)
      VALUES (2, 'Entrada', 5, 0, 5, 1, 'Carga inicial')`);
    idMovimiento = mov.insertId;
  });

  after(async () => {
    globalThis.fetch = fetchReal;
    delete process.env.APP_URL;
    delete process.env.ZOHO_SHEETS_REFRESH_TOKEN;
    process.env.NODE_ENV = "test";
    await cerrarBD();
  });

  test("completarFotos rellena inventario, cuadre y las filas de movimientos que no tenían foto", async () => {
    globalThis.fetch = zohoFalso;
    hojas = {
      [HOJA_INVENTARIO]: [{ ID: "2", Nombre: "Etiqueta prueba", Foto: "" }],
      [s.HOJA_CUADRE]: [{ ID: "2", Insumo: "Etiqueta prueba", Foto: "" }],
      [s.HOJA_ENTRADAS]: [{ "ID movimiento": String(idMovimiento), Insumo: "Etiqueta prueba", Foto: "" }],
      [s.HOJA_AJUSTES]: [],
      [s.HOJA_SALIDAS]: [],
    };

    const r = await s.completarFotos();
    const formula = `=IMAGE("${BASE}/api/insumos/2/imagen")`;
    assert.equal(hojas[HOJA_INVENTARIO][0].Foto, formula);
    assert.equal(hojas[s.HOJA_CUADRE][0].Foto, formula);
    assert.equal(hojas[s.HOJA_ENTRADAS][0].Foto, formula);
    assert.deepEqual(r, { insumos: 1, movimientos: { [s.HOJA_ENTRADAS]: 1, [s.HOJA_AJUSTES]: 0, [s.HOJA_SALIDAS]: 0 } });
  });

  test("las filas que arma la base traen la fórmula, también al pasar por map", async () => {
    const formula = `=IMAGE("${BASE}/api/insumos/2/imagen")`;
    const entradas = await s.filasEntradas();
    assert.equal(entradas.find((f) => f["ID movimiento"] === String(idMovimiento)).Foto, formula);
    const cuadre = await s.filasCuadre(2);
    assert.equal(cuadre[0].Foto, formula);
    const inventario = await s.filasInventario();
    assert.equal(inventario.find((f) => f.ID === "2").Foto, formula);
    assert.equal(inventario.find((f) => f.ID === "1").Foto, "");
  });

  test("completarFotos se niega a correr sin URL pública", async () => {
    const guardada = process.env.APP_URL;
    delete process.env.APP_URL;
    try {
      await assert.rejects(() => s.completarFotos(), /URL pública/);
    } finally {
      process.env.APP_URL = guardada;
    }
  });

  test("el endpoint de la imagen responde 404 sin foto o con un ID inválido", async () => {
    const { verImagenInsumo } = await import("../controllers/insumos-controller.js");
    const sinFoto = respuestaFalsa();
    await verImagenInsumo({ params: { id: "1" } }, sinFoto);
    assert.equal(sinFoto.codigo, 404);

    const invalido = respuestaFalsa();
    await verImagenInsumo({ params: { id: "abc" } }, invalido);
    assert.equal(invalido.codigo, 404);
  });

  test("el endpoint sirve la foto del insumo con caché corta", async () => {
    const { INSUMOS_DIR } = await import("../middlewares/upload-insumos.js");
    const nombre = `prueba-foto-${process.pid}.webp`;
    const archivo = path.join(INSUMOS_DIR, nombre);
    fs.mkdirSync(INSUMOS_DIR, { recursive: true });
    fs.writeFileSync(archivo, Buffer.from([0x52, 0x49, 0x46, 0x46]));
    try {
      const pool = (await import("../config/db.js")).default;
      await pool.query("UPDATE insumo SET imagen_url = ? WHERE id_insumo = 3", [`/storage/Insumos/${nombre}`]);
      const { verImagenInsumo } = await import("../controllers/insumos-controller.js");
      const res = respuestaFalsa();
      await verImagenInsumo({ params: { id: "3" } }, res);
      assert.equal(res.enviado, archivo);
      assert.match(res.cabeceras["Cache-Control"], /max-age=3600/);
    } finally {
      fs.rmSync(archivo, { force: true });
    }
  });
});

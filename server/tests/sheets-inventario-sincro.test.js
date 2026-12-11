/**
 * sheets-inventario-sincro.test.js — Pestañas de insumos en Zoho Sheets: cuadre, ajustes,
 * y la corrección del inventario al mover stock (por ejemplo, al aceptar una solicitud).
 *
 * La base es la de pruebas y Zoho se simula con fetch: no se toca el documento real.
 */
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { prepararBD, cerrarBD } from "./_bd-prueba.js";

const fetchReal = globalThis.fetch;
const TOKEN_URL = "https://accounts.zoho.com/oauth/v2/token";
const HOJA_INVENTARIO = "Inventario de insumos";

// Estado simulado del documento: nombre de pestaña → filas.
let hojas = {};
let llamadas = [];

const json = (cuerpo, status = 200) =>
  new Response(JSON.stringify(cuerpo), { status, headers: { "Content-Type": "application/json" } });

/** Imita las rutas de Zoho que usa el servicio: token, updaterecords y los métodos de pestaña. */
function zohoFalso(url, opts) {
  const u = String(url);
  llamadas.push({ url: u, body: opts?.body });
  if (u === TOKEN_URL) return json({ access_token: "tok" });

  if (u.endsWith("/updaterecords")) {
    const cuerpo = new URLSearchParams(opts.body);
    const hoja = cuerpo.get("worksheet_name");
    const [criterio] = JSON.parse(cuerpo.get("criteria_json"));
    const datos = JSON.parse(cuerpo.get("data"));
    const fila = (hojas[hoja] ?? []).find((r) => String(r[criterio.key]) === criterio.matcher);
    if (fila) Object.assign(fila, datos);
    return json({ status: "success", no_of_affected_rows: fila ? 1 : 0 });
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

/** Una fila vacía con todas las columnas de la pestaña (para que pasen las comprobaciones de encabezados). */
const vacia = (encabezados, extra) => Object.fromEntries([...encabezados.map((h) => [h, ""]), ...Object.entries(extra)]);

/** Espera a que se cumpla una condición (las sincronizaciones de refrescarEnHojas corren en segundo plano). */
async function esperar(condicion, ms = 3000) {
  const t0 = Date.now();
  while (!condicion()) {
    if (Date.now() - t0 > ms) throw new Error("Tiempo agotado esperando la sincronización");
    await new Promise((r) => setTimeout(r, 20));
  }
}

describe("cuadre de insumos (función pura)", () => {
  test("cuadra cuando el stock es entradas − salidas + ajustes netos", async () => {
    const { aFilaCuadre } = await import("../services/sheets-inventario.js");
    const f = aFilaCuadre({ id_insumo: 2, nombre: "Tóner", entradas: 4, salidas: 0, ajustes: -2, stock: 2 });
    assert.equal(f["Stock esperado"], "2");
    assert.equal(f["Ajustes netos"], "-2");
    assert.equal(f.Cuadra, "Sí");
  });

  test("marca No cuando el stock no coincide con el kárdex", async () => {
    const { aFilaCuadre } = await import("../services/sheets-inventario.js");
    const f = aFilaCuadre({ id_insumo: 2, nombre: "Tóner", entradas: 4, salidas: 0, ajustes: -2, stock: 3 });
    assert.equal(f.Cuadra, "No");
  });
});

describe("sincronización con la base de pruebas", () => {
  let pool, sheets, idAjusteExistente;

  before(async () => {
    await prepararBD();
    ({ default: pool } = await import("../config/db.js"));
    sheets = await import("../services/sheets-inventario.js");

    // Insumo 2: entrada de 5, salida de 2 → stock 3. Insumo 3: entrada de 4, ajuste de −2 → stock 2.
    // Insumo 1 se deja con stock 10 sin movimientos: no debe cuadrar.
    await pool.query("UPDATE insumo SET stock = 0 WHERE id_insumo IN (2, 3)");
    await pool.query(`INSERT INTO movimiento_inventario (id_insumo, tipo, cantidad, stock_anterior, stock_nuevo, id_empleado, motivo)
      VALUES (2, 'Entrada', 5, 0, 5, 1, 'Carga inicial'), (2, 'Salida', 2, 5, 3, 1, NULL),
             (3, 'Entrada', 4, 0, 4, 1, 'Carga inicial')`);
    const [ajuste] = await pool.query(`INSERT INTO movimiento_inventario (id_insumo, tipo, cantidad, stock_anterior, stock_nuevo, id_empleado, motivo)
      VALUES (3, 'Ajuste', 2, 4, 2, 1, 'Conteo físico')`);
    idAjusteExistente = ajuste.insertId;
    await pool.query("UPDATE insumo SET stock = 3 WHERE id_insumo = 2");
    await pool.query("UPDATE insumo SET stock = 2 WHERE id_insumo = 3");
  });

  after(async () => {
    globalThis.fetch = fetchReal;
    delete process.env.ZOHO_SHEETS_REFRESH_TOKEN;
    process.env.NODE_ENV = "test";
    await cerrarBD();
  });

  test("filasCuadre: cuadra donde el kárdex coincide con el stock y no donde no", async () => {
    const filas = await sheets.filasCuadre();
    const porId = Object.fromEntries(filas.map((f) => [f.ID, f]));

    assert.deepEqual(
      { e: porId["2"]["Entradas"], s: porId["2"]["Salidas"], a: porId["2"]["Ajustes netos"], st: porId["2"]["Stock actual"], c: porId["2"].Cuadra },
      { e: "5", s: "2", a: "0", st: "3", c: "Sí" }
    );
    assert.equal(porId["3"]["Ajustes netos"], "-2");
    assert.equal(porId["3"].Cuadra, "Sí");
    // Insumo 1 tiene stock 10 pero ningún movimiento: no cuadra.
    assert.equal(porId["1"].Cuadra, "No");
  });

  test("sincronizarAjustes agrega solo los ajustes que faltan y no repite los ya copiados", async () => {
    globalThis.fetch = zohoFalso;
    process.env.ZOHO_SHEETS_DOC_ID = "doc-prueba";
    process.env.ZOHO_SHEETS_CLIENT_ID = "cid";
    process.env.ZOHO_SHEETS_CLIENT_SECRET = "secreto";
    process.env.ZOHO_SHEETS_REFRESH_TOKEN = "refresco";
    hojas = {
      [sheets.HOJA_AJUSTES]: [vacia(sheets.ENCABEZADOS_AJUSTES, { "ID movimiento": String(idAjusteExistente) })],
    };
    llamadas = [];

    // Un ajuste nuevo del insumo 2 (stock 3 → 2), con el stock actualizado para que cuadre.
    const [nuevo] = await (await import("../config/db.js")).default.query(
      `INSERT INTO movimiento_inventario (id_insumo, tipo, cantidad, stock_anterior, stock_nuevo, id_empleado, motivo)
       VALUES (2, 'Ajuste', 1, 3, 2, 1, 'Merma')`
    );
    await (await import("../config/db.js")).default.query("UPDATE insumo SET stock = 2 WHERE id_insumo = 2");

    const r = await sheets.sincronizarAjustes();
    assert.deepEqual(r, { agregadas: 1, total: 2 });
    const agregadas = hojas[sheets.HOJA_AJUSTES].filter((f) => f["ID movimiento"] !== String(idAjusteExistente));
    assert.equal(agregadas.length, 1);
    assert.equal(agregadas[0]["ID movimiento"], String(nuevo.insertId));
    assert.equal(agregadas[0].Insumo, "Etiqueta prueba");
    assert.equal(agregadas[0].Cantidad, "1");
    assert.equal(agregadas[0].Motivo, "Merma");

    // Segunda corrida: nada nuevo, no se manda ningún "records.add".
    llamadas = [];
    const r2 = await sheets.sincronizarAjustes();
    assert.deepEqual(r2, { agregadas: 0, total: 2 });
    assert.equal(llamadas.some((l) => l.url.includes("worksheet.records.add")), false);
  });

  test("refrescarEnHojas corrige el inventario y el cuadre con el stock nuevo y copia la salida", async () => {
    globalThis.fetch = zohoFalso;
    process.env.NODE_ENV = "development";
    const db = (await import("../config/db.js")).default;

    // Igual que al aceptar una solicitud: el stock del insumo 1 baja de 10 a 8 con una salida.
    await db.query("UPDATE insumo SET stock = 8 WHERE id_insumo = 1");
    await db.query(`INSERT INTO movimiento_inventario (id_insumo, tipo, cantidad, stock_anterior, stock_nuevo, id_empleado, motivo)
       VALUES (1, 'Salida', 2, 10, 8, 1, NULL)`);

    hojas = {
      [sheets.HOJA_SALIDAS]: [],
      [sheets.HOJA_CUADRE]: [vacia(sheets.ENCABEZADOS_CUADRE, { ID: "1", Insumo: "Tóner prueba" })],
      [HOJA_INVENTARIO]: [vacia(sheets.ENCABEZADOS, { ID: "1", Nombre: "Tóner prueba", Existencias: "10" })],
    };
    llamadas = [];

    sheets.refrescarEnHojas({ insumos: [1], salidas: true });

    // La pestaña de salidas recibe todas las salidas: la del setup (insumo 2) y la nueva (insumo 1).
    const inventario = () => hojas[HOJA_INVENTARIO][0];
    const cuadre = () => hojas[sheets.HOJA_CUADRE][0];
    const salidaNueva = () => (hojas[sheets.HOJA_SALIDAS] ?? []).find((f) => f.Insumo === "Tóner prueba");
    await esperar(() => inventario().Existencias === "8"
      && cuadre()["Stock actual"] === "8"
      && salidaNueva() !== undefined);

    assert.equal(inventario().Existencias, "8");
    assert.equal(cuadre()["Salidas"], "2");
    assert.equal(cuadre().Cuadra, "No"); // salida sin entrada registrada: el kárdex no cuadra con el stock
    assert.equal(salidaNueva().Cantidad, "2");
    assert.equal(hojas[sheets.HOJA_SALIDAS].length, 2);
  });

  test("refrescarEnHojas no hace nada en pruebas", async () => {
    globalThis.fetch = zohoFalso;
    process.env.NODE_ENV = "test";
    llamadas = [];
    sheets.refrescarEnHojas({ insumos: [1], entradas: true, ajustes: true, salidas: true });
    await new Promise((r) => setTimeout(r, 50));
    assert.equal(llamadas.length, 0);
  });
});

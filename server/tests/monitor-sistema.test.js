/**
 * monitor-sistema.test.js — Contrato de estadoSistema() que consume el Monitor HelpDesk.
 *
 * Verifica que cada sección llegue con datos reales (o con { error } explícito),
 * nunca vacía, sobre la base de prueba sembrada por _bd-prueba.js.
 */
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { prepararBD, cerrarBD } from "./_bd-prueba.js";

let estado;

describe("estado del sistema (monitor)", () => {
  before(async () => {
    await prepararBD();
    const { estadoSistema } = await import("../services/monitorService.js");
    estado = await estadoSistema();
  });
  after(cerrarBD);

  test("los cinco servicios vienen con estado, latencia y detalle", () => {
    assert.equal(estado.servicios.length, 5);
    for (const s of estado.servicios) {
      assert.ok(["ok", "error", "desactivado"].includes(s.estado), s.clave);
      assert.equal(typeof s.ms, "number", `${s.clave}: latencia`);
      assert.ok(s.detalle, `${s.clave}: detalle`);
    }
  });

  test("recursos del equipo: CPU, RAM, disco de storage y del proyecto", () => {
    const r = estado.recursos;
    assert.ok(!r.error, r.error);
    assert.equal(typeof r.cpus, "number");
    assert.ok(r.ram.total_gb > 0);
    assert.ok(r.disco.total_gb >= 0);
    if (r.disco_proyecto) assert.ok(r.disco_proyecto.total_gb >= 0);
  });

  test("host y proceso Node con velocidad de CPU y memoria externa", () => {
    assert.ok(estado.host.cpu_mhz === null || typeof estado.host.cpu_mhz === "number");
    assert.equal(typeof estado.servidor.memoria.externa_mb, "number");
  });

  test("operación: insumos activos y sin stock, con números exactos", () => {
    assert.ok(!estado.operacion.error, estado.operacion.error);
    // _bd-prueba.js siembra 3 insumos activos con stock 10, 5 y 1: ninguno en cero.
    assert.deepEqual(estado.operacion.insumos, { activos: 3, sin_stock: 0 });
  });

  test("alertas del día: contadores de errores y avisos", () => {
    assert.equal(typeof estado.alertas_hoy.errores, "number");
    assert.equal(typeof estado.alertas_hoy.advertencias, "number");
  });

  test("base de datos: pool, tamaño y número de tablas", () => {
    assert.ok(!estado.mysql.error, estado.mysql.error);
    assert.ok(estado.mysql.tablas > 0);
    assert.equal(typeof estado.mysql.tamano_mb, "number");
    assert.match(estado.mysql.version, /^\d+\.\d+/);
  });

  test("trae alertas con estado general", () => {
    assert.ok(Array.isArray(estado.alertas));
    assert.ok(["Operativo", "Con avisos", "Crítico"].includes(estado.estado_general.nivel));
  });

  test("conectados, accesos de hoy y seguridad", () => {
    assert.ok(Array.isArray(estado.conectados));
    assert.equal(estado.accesos_hoy.por_hora.length, 24);
    assert.equal(typeof estado.seguridad.https, "boolean");
    assert.equal(typeof estado.seguridad.bloqueos_429_hoy, "number");
    assert.ok(Array.isArray(estado.fallidos.recientes));
  });

  test("CPU por núcleo, discos, rutas, archivos y respaldo", () => {
    assert.ok(Array.isArray(estado.cpu.nucleos));
    assert.ok(estado.discos.length >= 1);
    assert.ok(Array.isArray(estado.rutas.uso) && Array.isArray(estado.rutas.lentas));
    assert.ok(Array.isArray(estado.archivos.carpetas));
    assert.ok(["ok", "atrasado", "sin_respaldo"].includes(estado.respaldo.estado));
  });

  test("historial: rango válido responde la serie; otro rango es 400", async () => {
    const { getHistorial } = await import("../controllers/monitor-controller.js");
    const res = () => { const r = { statusCode: 200, body: null }; r.status = (c) => { r.statusCode = c; return r; }; r.json = (b) => { r.body = b; return r; }; return r; };
    const malo = res(); await getHistorial({ query: { rango: "7d" } }, malo);
    assert.equal(malo.statusCode, 400);
    const bueno = res(); await getHistorial({ query: { rango: "1h" } }, bueno);
    assert.equal(bueno.statusCode, 200);
    assert.deepEqual([bueno.body.rango, Array.isArray(bueno.body.muestras)], ["1h", true]);
    const def = res(); await getHistorial({ query: {} }, def);
    assert.equal(def.body.rango, "24h");
  });
});

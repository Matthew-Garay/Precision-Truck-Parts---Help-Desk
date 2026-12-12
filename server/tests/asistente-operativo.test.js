/**
 * asistente-operativo.test.js — Herramientas del asistente para soporte técnico: resumen de SLA,
 * pendientes y stock crítico; historial de un ticket; y nota de cierre propuesta.
 *
 * Permisos: un empleado no recibe estas herramientas en la petición a Gemini y, si el modelo las
 * pide de todos modos, el ejecutor responde sin datos. Gemini se simula (no se llama a la red).
 */
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { prepararBD, cerrarBD } from "./_bd-prueba.js";

const EMPLEADO = 3;
const SOPORTE = 1;

let pool, consultas, asistente;
const originalFetch = globalThis.fetch;
const enviadas = [];
let cola = [];

/** Cada llamada a Gemini consume la siguiente respuesta de la cola y queda registrada en `enviadas`. */
function simularGemini(respuestas) {
  cola = [...respuestas];
  enviadas.length = 0;
  globalThis.fetch = async (_url, opts) => {
    enviadas.push(JSON.parse(opts.body));
    const siguiente = cola.shift() ?? respuestaTexto("");
    return new Response(JSON.stringify(siguiente), { status: 200, headers: { "content-type": "application/json" } });
  };
}
const llamada = (name, args) => ({ candidates: [{ content: { role: "model", parts: [{ functionCall: { name, args } }] } }] });
const respuestaTexto = (t) => ({ candidates: [{ content: { role: "model", parts: [{ text: t }] } }] });
const declaraciones = (cuerpo) => (cuerpo.tools?.[0]?.functionDeclarations ?? []).map((d) => d.name);
const respuestaDeHerramienta = (cuerpo) => cuerpo.contents.at(-1).parts[0].functionResponse.response;

describe("herramientas operativas del asistente", () => {
  before(async () => {
    process.env.GEMINI_API_KEY = "clave-de-prueba";
    await prepararBD();
    ({ default: pool } = await import("../config/db.js"));
    consultas = await import("../services/asistente-consultas.js");
    asistente = await import("../services/asistente.js");

    // Tres tickets en proceso: uno por vencer el SLA sin técnico, uno vencido, uno reciente.
    // Un cuarto resuelto con comentario de cierre. El correo de la descripción no debe salir.
    await pool.query(`INSERT INTO ticket (id_ticket, folio_ticket, titulo, descripcion, prioridad, estatus, id_empleado, id_categoria, id_tecnico, fecha_subido, fecha_resuelto)
      VALUES (101, 'ST-20261210-0101', 'Impresora sin red, escribe a ana@ejemplo.com', 'No imprime en recepción. Contacto: ana@ejemplo.com', 'Alta', 'En proceso', ?, 1, NULL, NOW() - INTERVAL 47 HOUR, NULL),
             (102, 'ST-20261210-0102', 'Monitor parpadea', 'Parpadea al encender.', 'Media', 'En proceso', ?, 1, ?, NOW() - INTERVAL 50 HOUR, NULL),
             (103, 'ST-20261210-0103', 'Teclado con falla', 'No responde una tecla.', 'Baja', 'En proceso', ?, 1, 2, NOW(), NULL),
             (104, 'ST-20261210-0104', 'Impresora sin tinta', 'Sin impresión en color.', 'Baja', 'Resuelto', ?, 1, ?, NOW() - INTERVAL 3 DAY, NOW() - INTERVAL 2 DAY)`,
      [EMPLEADO, EMPLEADO, SOPORTE, EMPLEADO, EMPLEADO, SOPORTE]);
    await pool.query(`UPDATE ticket SET comentarios = 'Se reinstaló el controlador de impresión.' WHERE id_ticket = 104`);
    await pool.query(`INSERT INTO bitacora (entidad, id_registro, campo, valor_anterior, valor_nuevo, id_empleado) VALUES
      ('ticket', 102, 'estatus', 'En proceso', 'Resuelto', ?),
      ('ticket', 102, 'id_tecnico', '3', '1', ?)`, [SOPORTE, SOPORTE]);
    await pool.query(`INSERT INTO solicitud (id_solicitud, folio_solicitud, estatus, prioridad, id_empleado)
      VALUES (101, 'SAL-20261210-0101', 'En proceso', 'Media', ?)`, [EMPLEADO]);
  });

  after(async () => {
    globalThis.fetch = originalFetch;
    await cerrarBD();
  });

  test("solo el rol de soporte recibe las declaraciones de las herramientas operativas", () => {
    const nombres = consultas.HERRAMIENTAS.map((h) => h.name);
    assert.ok(!nombres.includes("resumen_operativo"));
    assert.ok(!nombres.includes("historial_ticket"));
    const soporte = consultas.HERRAMIENTAS_SOPORTE.map((h) => h.name);
    assert.ok(soporte.includes("resumen_operativo"));
    assert.ok(soporte.includes("historial_ticket"));
    assert.ok(soporte.includes("consultar_tickets"));
  });

  test("el ejecutor rechaza las operativas para un empleado, sin consultar la base", async () => {
    const ctx = { idEmpleado: EMPLEADO, esAdmin: false, esSoporte: false };
    assert.deepEqual(await consultas.ejecutarHerramienta("resumen_operativo", {}, ctx), { error: "Herramienta no disponible." });
    assert.deepEqual(await consultas.ejecutarHerramienta("historial_ticket", { folio: "ST-20261210-0102" }, ctx), { error: "Herramienta no disponible." });
  });

  test("un empleado que pide un resumen de soporte no recibe datos del sistema", async () => {
    simularGemini([llamada("resumen_operativo", {}), respuestaTexto("No puedo mostrar ese resumen.")]);
    const r = await asistente.pasosParaProblema("¿qué tickets están por vencer el SLA hoy?", EMPLEADO, [], { esAdmin: false, esSoporte: false });
    assert.ok(!declaraciones(enviadas[0]).includes("resumen_operativo"));
    assert.deepEqual(respuestaDeHerramienta(enviadas[1]), { error: "Herramienta no disponible." });
    assert.ok(r.pasos.includes("No puedo mostrar ese resumen."));
  });

  test("soporte recibe el resumen con los conteos reales y sin correos", async () => {
    simularGemini([llamada("resumen_operativo", { limite: 5 }), respuestaTexto("Hay 1 ticket por vencer y 1 vencido.")]);
    const r = await asistente.pasosParaProblema("dame el resumen operativo de hoy", SOPORTE, [], { esAdmin: false, esSoporte: true });
    assert.ok(declaraciones(enviadas[0]).includes("resumen_operativo"));
    const resumen = respuestaDeHerramienta(enviadas[1]);
    assert.equal(resumen.tickets.en_proceso, 3);
    assert.equal(resumen.tickets.sin_asignar, 1);
    assert.equal(resumen.tickets.por_vencer, 1);
    assert.equal(resumen.tickets.vencidos, 1);
    assert.equal(resumen.solicitudes_pendientes.total, 1);
    assert.ok(resumen.stock_critico.total >= 1);
    assert.ok(!JSON.stringify(resumen).includes("@"));
    // Consultar datos de soporte no debe marcar la respuesta como "sin procedimiento aprobado".
    assert.ok(!/procedimientos aprobados/.test(r.pasos));
    assert.equal(r.generico, false);
  });

  test("historial_ticket: con folio completo devuelve el ticket sin correos y sin ids en los cambios", async () => {
    const r = await consultas.ejecutarHerramienta("historial_ticket", { folio: "ST-20261210-0102" }, { idEmpleado: SOPORTE, esSoporte: true });
    assert.equal(r.ticket.folio, "ST-20261210-0102");
    assert.equal(r.ticket.estatus, "En proceso");
    const estatus = r.cambios.find((c) => c.campo === "estatus");
    assert.deepEqual([estatus.de, estatus.a], ["En proceso", "Resuelto"]);
    const tecnico = r.cambios.find((c) => c.campo === "técnico");
    assert.ok(tecnico);
    assert.equal(tecnico.de, undefined);
    assert.equal(tecnico.a, undefined);
    assert.ok(!JSON.stringify(r).includes("@"));
  });

  test("historial_ticket: un folio parcial que coincide con un solo ticket lo encuentra", async () => {
    const r = await consultas.ejecutarHerramienta("historial_ticket", { folio: "0101" }, { idEmpleado: SOPORTE, esSoporte: true });
    assert.equal(r.ticket.folio, "ST-20261210-0101");
    assert.ok(r.ticket.descripcion.includes("[correo]"));
    assert.ok(!r.ticket.descripcion.includes("ana@"));
  });

  test("historial_ticket: un folio que no existe responde con error", async () => {
    const r = await consultas.ejecutarHerramienta("historial_ticket", { folio: "ST-20261210-0199" }, { idEmpleado: SOPORTE, esSoporte: true });
    assert.ok(r.error);
    assert.equal(r.ticket, undefined);
  });

  test("nota de cierre: el borrador solo conserva el folio del ticket consultado", async () => {
    simularGemini([respuestaTexto(JSON.stringify({ nota: "Se reinstaló el controlador. Quedó resuelto. Ver ST-20261210-0104 y ST-99999999-0009." }))]);
    const r = await asistente.borradorNotaCierre("ST-20261210-0102", SOPORTE);
    assert.equal(r.folio, "ST-20261210-0102");
    assert.ok(!r.nota.includes("ST-20261210-0104"));
    assert.ok(!r.nota.includes("ST-99999999-0009"));
    assert.ok(r.nota.includes("[folio no verificado]"));
  });

  test("nota de cierre: a Gemini no llega el correo del ticket", async () => {
    simularGemini([respuestaTexto(JSON.stringify({ nota: "Se resolvió la impresión." }))]);
    await asistente.borradorNotaCierre("ST-20261210-0101", SOPORTE);
    assert.ok(!JSON.stringify(enviadas[0]).includes("ana@ejemplo.com"));
  });

  test("nota de cierre: si el ticket no existe no llama a Gemini", async () => {
    simularGemini([]);
    const r = await asistente.borradorNotaCierre("ST-20261210-0199", SOPORTE);
    assert.ok(r.error);
    assert.equal(enviadas.length, 0);
  });
});

describe("detección de la petición de nota de cierre", () => {
  test("reconoce la petición de nota y redacción de cierre", async () => {
    const { esPedidoNotaCierre } = await import("../utils/asistente-texto.js");
    assert.equal(esPedidoNotaCierre("redacta la nota de cierre de ST-20261210-0001"), true);
    assert.equal(esPedidoNotaCierre("genera una resolución para el ticket ST-20261210-0001"), true);
    assert.equal(esPedidoNotaCierre("borrador de cierre del ticket 0001"), true);
  });

  test("no confunde otras frases con la nota de cierre", async () => {
    const { esPedidoNotaCierre } = await import("../utils/asistente-texto.js");
    assert.equal(esPedidoNotaCierre("crea un ticket: la impresora no imprime"), false);
    assert.equal(esPedidoNotaCierre("¿qué resolución tiene el monitor?"), false);
    assert.equal(esPedidoNotaCierre("¿qué tickets están por vencer?"), false);
  });
});

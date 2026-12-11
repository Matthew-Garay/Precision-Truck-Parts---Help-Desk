/**
 * cierre-tickets.test.js — Cierre automático a los 4 días, aviso al día 3, reapertura y
 * cierre por calificación. Corre sobre la base de prueba (precision_helpdesk_test).
 */
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { prepararBD, cerrarBD } from "./_bd-prueba.js";

let pool, Ticket, cierre;
let contador = 0;

// Crea un ticket del empleado 3 resuelto hace `dias` días (o en el estatus indicado).
async function crearTicket({ estatus = "Resuelto", dias = 5, calificacion = null } = {}) {
  contador++;
  const folio = `ST-TST-${String(contador).padStart(4, "0")}`;
  const resuelto = estatus === "En proceso" ? null : dias;
  const [r] = await pool.query(
    `INSERT INTO ticket (folio_ticket, titulo, descripcion, estatus, prioridad, id_empleado, id_categoria,
                         fecha_subido, fecha_resuelto, calificacion)
     VALUES (?, 'Impresora prueba', 'Descripción de prueba', ?, 'Media', 3, 1,
             DATE_SUB(NOW(), INTERVAL ? DAY), ${resuelto === null ? "NULL" : "DATE_SUB(NOW(), INTERVAL ? DAY)"}, ?)`,
    resuelto === null ? [folio, estatus, dias + 1, calificacion] : [folio, estatus, dias + 1, resuelto, calificacion]
  );
  return r.insertId;
}

const estadoDe = async (id) => (await pool.query(
  "SELECT estatus, fecha_cierre, aviso_cierre, calificacion, fecha_resuelto FROM ticket WHERE id_ticket = ?", [id]))[0][0];

describe("cierre automático y reapertura de tickets", () => {
  before(async () => {
    await prepararBD();
    ({ default: pool } = await import("../config/db.js"));
    ({ default: Ticket } = await import("../services/ticket.js"));
    cierre = await import("../services/cierre-tickets.js");
  });
  after(cerrarBD);

  test("cierra a los 4 días un ticket resuelto que no se reabrió ni se calificó", async () => {
    const viejo = await crearTicket({ dias: 5 });
    const reciente = await crearTicket({ dias: 2 });
    await cierre.cerrarTicketsVencidos();
    assert.notEqual((await estadoDe(viejo)).fecha_cierre, null);
    assert.equal((await estadoDe(reciente)).fecha_cierre, null);
    // El estatus no cambia: las métricas de "Resuelto" siguen igual.
    assert.equal((await estadoDe(viejo)).estatus, "Resuelto");
  });

  test("marca el aviso al día 3 cuando el correo sale, y no lo vuelve a enviar", async () => {
    const id = await crearTicket({ dias: 3 });
    let enviados = 0;
    const enviar = async () => { enviados++; return true; };
    await cierre.avisarCierresProximos({ enviar });
    assert.notEqual((await estadoDe(id)).aviso_cierre, null);
    const primero = enviados;
    await cierre.avisarCierresProximos({ enviar });
    assert.equal(enviados, primero, "el mismo ticket no debe recibir otro aviso");
  });

  test("si el correo no sale (sin SMTP o con error), el aviso queda pendiente para el siguiente ciclo", async () => {
    const id = await crearTicket({ dias: 3 });
    await cierre.avisarCierresProximos({ enviar: async () => false });
    assert.equal((await estadoDe(id)).aviso_cierre, null);
    await cierre.avisarCierresProximos({ enviar: async () => { throw new Error("SMTP caído"); } });
    assert.equal((await estadoDe(id)).aviso_cierre, null);
  });

  test("el dueño puede reabrir un ticket cerrado: vuelve a En proceso y conserva el historial", async () => {
    const id = await crearTicket({ dias: 6 });
    await cierre.cerrarTicketsVencidos();
    const r = await Ticket.reabrir(id, 3, "el problema volvió");
    assert.equal(r.ok, true);
    const s = await estadoDe(id);
    assert.equal(s.estatus, "En proceso");
    assert.equal(s.fecha_cierre, null);
    assert.equal(s.fecha_resuelto, null);
    const [bit] = await pool.query("SELECT campo, valor_nuevo FROM bitacora WHERE entidad='ticket' AND id_registro=? AND campo='Reapertura'", [id]);
    assert.equal(bit[0]?.valor_nuevo, "el problema volvió");
    // Reabierto, ya no se cierra por tiempo.
    await cierre.cerrarTicketsVencidos();
    assert.equal((await estadoDe(id)).fecha_cierre, null);
  });

  test("otro empleado no puede reabrir el ticket", async () => {
    const id = await crearTicket({ dias: 1 });
    const r = await Ticket.reabrir(id, 1, null);
    assert.equal(r.error, "forbidden");
    assert.equal((await estadoDe(id)).estatus, "Resuelto");
  });

  test("no se reabre un ticket en proceso", async () => {
    const id = await crearTicket({ estatus: "En proceso" });
    const r = await Ticket.reabrir(id, 3, null);
    assert.equal(r.error, "not_allowed");
  });

  test("calificar la atención cierra el ticket al momento", async () => {
    const id = await crearTicket({ dias: 1 });
    assert.equal((await estadoDe(id)).fecha_cierre, null);
    await Ticket.guardarCalificacion(id, 5);
    const s = await estadoDe(id);
    assert.equal(s.calificacion, 5);
    assert.notEqual(s.fecha_cierre, null);
  });
});

/**
 * monitor-tickets.test.js — Indicadores del monitor en vivo (Ticket.getMonitor).
 * SLA: 48 h desde la apertura (2880 min); aviso entre 46.5 h y 48 h.
 */
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { prepararBD, cerrarBD } from "./_bd-prueba.js";

let pool, Ticket;

describe("monitor de tickets", () => {
  before(async () => {
    await prepararBD();
    pool   = (await import("../config/db.js")).default;
    Ticket = (await import("../services/ticket.js")).default;

    const [[emp]] = await pool.query("SELECT id_empleado FROM empleado ORDER BY id_empleado LIMIT 1");
    const [c] = await pool.query("INSERT INTO categoria (nombre_categoria) VALUES ('Red') ON DUPLICATE KEY UPDATE id_categoria = LAST_INSERT_ID(id_categoria)");
    const idCat = c.insertId;
    const [[tec]] = await pool.query("SELECT id_empleado FROM empleado WHERE id_empleado <> ? ORDER BY id_empleado LIMIT 1", [emp.id_empleado]);
    const tecnico = tec?.id_empleado ?? emp.id_empleado;

    // [folio, estatus, prioridad, técnico, fecha_subido (SQL), fecha_resuelto (SQL|null)]
    const filas = [
      ["MON-1", "En proceso", "Media",  null,    "NOW() - INTERVAL 1 HOUR",  null],                 // sin asignar, reciente
      ["MON-2", "En proceso", "Alta",   tecnico, "NOW() - INTERVAL 47 HOUR", null],                 // por vencer
      ["MON-3", "En proceso", "Urgente",tecnico, "NOW() - INTERVAL 50 HOUR", null],                 // vencido
      ["MON-4", "Resuelto",   "Media",  tecnico, "NOW() - INTERVAL 3 HOUR",  "NOW()"],               // cerrado dentro de SLA
      ["MON-5", "Resuelto",   "Baja",   tecnico, "NOW() - INTERVAL 60 HOUR", "NOW() - INTERVAL 10 HOUR"], // cerrado fuera de SLA
    ];
    for (const [folio, estatus, prioridad, tec, subido, resuelto] of filas) {
      await pool.query(
        `INSERT INTO ticket (folio_ticket, titulo, descripcion, estatus, prioridad, id_empleado, id_categoria, id_tecnico, fecha_subido, fecha_resuelto)
         VALUES (?, ?, 'prueba', ?, ?, ?, ?, ?, ${subido}, ${resuelto ?? "NULL"})`,
        [folio, `Ticket ${folio}`, estatus, prioridad, emp.id_empleado, idCat, tec]
      );
    }
  });
  after(cerrarBD);

  test("cuenta sin asignar, en progreso, por vencer y vencidos", async () => {
    const m = await Ticket.getMonitor();
    assert.equal(m.resumen.sin_asignar, 1);
    assert.equal(m.resumen.en_progreso, 2);
    assert.equal(m.resumen.por_vencer, 1);
    assert.equal(m.resumen.vencidos, 1);
  });

  test("cumplimiento de SLA y tiempo de resolución de los últimos 7 días", async () => {
    const m = await Ticket.getMonitor();
    assert.equal(m.sla.cerrados, 2);
    assert.equal(m.sla.dentro, 1);
    assert.equal(m.sla.porcentaje, 50);
    // MON-4 ≈ 3 h y MON-5 ≈ 50 h → promedio ≈ 26.5 h
    assert.ok(m.mttr_horas > 25 && m.mttr_horas < 28, `mttr ${m.mttr_horas}`);
  });

  test("carga por técnico y prioridades de lo abierto", async () => {
    const m = await Ticket.getMonitor();
    const top = m.carga[0];
    assert.equal(top.activos, 2);
    assert.equal(top.vencidos, 1);
    assert.equal(m.prioridades.Urgente, 1);
    assert.equal(m.prioridades.Alta, 1);
    // MON-1 (Media) sigue abierto; los resueltos MON-4 (Media) y MON-5 (Baja) no cuentan.
    assert.equal(m.prioridades.Media, 1, "solo MON-1 sigue abierto con prioridad Media");
    assert.equal(m.prioridades.Baja, 0, "MON-5 está resuelto");
  });
});

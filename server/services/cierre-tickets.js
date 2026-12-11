/**
 * cierre-tickets.js — Cierre automático de tickets resueltos y aviso previo al empleado.
 *
 * Reglas (un ticket resuelto por Soporte):
 *   · día 3 desde la resolución: se avisa por correo que se cerrará en 1 día (una sola vez);
 *   · día 4: se cierra (fecha_cierre). Si el empleado lo califica antes, se cierra al calificar.
 *   · El empleado puede reabrirlo mientras esté resuelto o cerrado (ticket.reabrir).
 * El estatus sigue siendo "Resuelto": las métricas no cambian.
 *
 * @module server/services/cierre-tickets
 * @exports avisarCierresProximos, cerrarTicketsVencidos, procesarCierres, DIAS_PARA_AVISO, DIAS_PARA_CIERRE
 */
import pool from '../config/db.js';
import { enviarCorreo } from '../config/mailer.js';
import { getIO } from '../config/socket-instance.js';

export const DIAS_PARA_AVISO = 3;
export const DIAS_PARA_CIERRE = 4;

const escapar = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const cuerpoCorreo = (titulo, parrafos) => `<!DOCTYPE html><html lang="es"><body style="font-family:Arial,sans-serif;color:#111827;line-height:1.5">
  <h2 style="color:#F47920;margin:0 0 12px">Precision HelpDesk</h2>
  ${parrafos.map((p) => `<p style="margin:0 0 12px">${p}</p>`).join('')}
  <p style="margin:16px 0 0;font-size:12px;color:#6b7280">Ticket: ${escapar(titulo)}</p>
</body></html>`;

async function avisarSocket(t, estatusCerrado) {
  try {
    getIO().to(`empleado_${t.id_empleado}`).emit('ticket:actualizado', {
      id_ticket: t.id_ticket, folio_ticket: t.folio_ticket, titulo: t.titulo, estatus: 'Resuelto', cerrado: estatusCerrado,
    });
  } catch { /* sin socket: el cambio ya está guardado */ }
}

/**
 * Avisa por correo a los tickets resueltos hace 3 días o más que aún no se cierran.
 * El aviso se marca solo cuando el correo sale: si SMTP no está configurado o falla, se reintenta en el siguiente ciclo.
 * `enviar` se puede cambiar en pruebas; por defecto usa el correo del sistema.
 */
export async function avisarCierresProximos({ enviar = enviarCorreo } = {}) {
  const [filas] = await pool.query(
    `SELECT t.id_ticket, t.folio_ticket, t.titulo, e.email, e.nombre
       FROM ticket t JOIN empleado e ON e.id_empleado = t.id_empleado
      WHERE t.estatus = 'Resuelto' AND t.fecha_cierre IS NULL AND t.aviso_cierre IS NULL
        AND t.fecha_resuelto <= NOW() - INTERVAL ? DAY`,
    [DIAS_PARA_AVISO]);
  let avisos = 0;
  for (const t of filas) {
    try {
      const enviado = await enviar({
        to: t.email,
        asunto: `Tu ticket ${t.folio_ticket} se cerrará en 1 día`,
        html: cuerpoCorreo(t.titulo, [
          `Hola ${escapar(t.nombre)}, Soporte resolvió tu ticket <strong>${escapar(t.folio_ticket)}</strong>.`,
          `Si todo quedó bien, no necesitas hacer nada: se cerrará automáticamente en 1 día.`,
          `Si el problema sigue, reábrelo desde Mis tickets. También puedes calificar la atención.`,
        ]),
        texto: `Tu ticket ${t.folio_ticket} se cerrará en 1 día. Si el problema sigue, reábrelo desde Mis tickets.`,
      });
      if (!enviado) continue;
      const [r] = await pool.query(
        `UPDATE ticket SET aviso_cierre = NOW()
          WHERE id_ticket = ? AND aviso_cierre IS NULL AND fecha_cierre IS NULL AND estatus = 'Resuelto'`,
        [t.id_ticket]);
      if (r.affectedRows) avisos++;
    } catch (err) {
      console.error('[cierre aviso]', t.folio_ticket, err.message);
    }
  }
  return { avisos, candidatos: filas.length };
}

/** Cierra los tickets resueltos hace 4 días o más que el empleado no reabrió ni calificó. */
export async function cerrarTicketsVencidos() {
  const [filas] = await pool.query(
    `SELECT t.id_ticket, t.id_empleado, t.folio_ticket, t.titulo, e.email, e.nombre
       FROM ticket t JOIN empleado e ON e.id_empleado = t.id_empleado
      WHERE t.estatus = 'Resuelto' AND t.fecha_cierre IS NULL
        AND t.fecha_resuelto <= NOW() - INTERVAL ? DAY`,
    [DIAS_PARA_CIERRE]);
  let cerrados = 0;
  for (const t of filas) {
    const [r] = await pool.query(
      `UPDATE ticket SET fecha_cierre = NOW()
        WHERE id_ticket = ? AND fecha_cierre IS NULL AND estatus = 'Resuelto'`,
      [t.id_ticket]);
    if (r.affectedRows === 0) continue;
    cerrados++;
    await avisarSocket(t, true);
    try {
      await enviarCorreo({
        to: t.email,
        asunto: `Tu ticket ${t.folio_ticket} se cerró`,
        html: cuerpoCorreo(t.titulo, [
          `Hola ${escapar(t.nombre)}, tu ticket <strong>${escapar(t.folio_ticket)}</strong> se cerró tras 4 días sin respuesta.`,
          `Si el problema volvió, puedes reabrirlo desde Mis tickets: se conserva todo el historial.`,
        ]),
        texto: `Tu ticket ${t.folio_ticket} se cerró. Si el problema volvió, reábrelo desde Mis tickets.`,
      });
    } catch (err) {
      console.error('[cierre correo]', t.folio_ticket, err.message);
    }
  }
  return { cerrados, candidatos: filas.length };
}

/** Un ciclo completo: primero los avisos, luego los cierres. Lo llama el planificador cada 10 minutos. */
export async function procesarCierres() {
  const avisos = await avisarCierresProximos();
  const cierres = await cerrarTicketsVencidos();
  return { avisos, cierres };
}

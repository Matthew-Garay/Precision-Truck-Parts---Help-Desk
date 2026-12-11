/**
 * asistente-acciones.js — Crea tickets y solicitudes cuando el asistente ya tiene
 * todos los datos. Usa los mismos modelos y eventos que los controladores de
 * tickets y solicitudes, para que el registro se vea igual que uno hecho a mano.
 *
 * @module server/services/asistente-acciones
 * @exports crearTicketDesdeAsistente, crearSolicitudDesdeAsistente
 */
import Ticket from './ticket.js';
import Solicitud from './solicitud.js';
import Empleado from './empleado.js';
import { getIO } from '../config/socket-instance.js';
import { cache } from '../config/cache.js';

/** Crea el ticket y avisa a la persona y a los administradores. Devuelve { id_ticket, folio_ticket }. */
export async function crearTicketDesdeAsistente({ titulo, descripcion, prioridad, id_categoria, id_empleado }) {
  const ticket = await Ticket.crear({ titulo, descripcion, prioridad, id_empleado, id_categoria });
  // Auditoría: queda constancia de que el ticket lo creó el asistente y no la persona a mano.
  await Ticket.registrarCambio(ticket.id_ticket, id_empleado, 'Origen', null, 'Asistente de soporte');
  cache.del('metricas:dashboard');
  try {
    getIO().to(`empleado_${id_empleado}`).emit('ticket:confirmado', {
      id_ticket: ticket.id_ticket, folio_ticket: ticket.folio_ticket, titulo, prioridad,
    });
  } catch { /* sin socket: el ticket ya está guardado */ }
  try {
    const emp = await Empleado.getResumen(id_empleado);
    getIO().to('admins').emit('ticket:nuevo', {
      id_ticket: ticket.id_ticket, folio_ticket: ticket.folio_ticket, titulo, prioridad,
      id_empleado, nombre_empleado: emp.nombre_empleado, departamento: emp.nombre_puesto,
    });
  } catch (err) {
    console.error('[asistente ticket:nuevo]', err.message);
  }
  return ticket;
}

/**
 * Crea la solicitud y avisa a los administradores. Los errores de stock llegan
 * con statusCode 400 (el mismo mensaje que el formulario de solicitud).
 */
export async function crearSolicitudDesdeAsistente({ prioridad, id_empleado, insumos, observaciones_generales }) {
  const resultado = await Solicitud.crear({ prioridad, id_empleado, insumos, observaciones_generales });
  try {
    const emp = await Empleado.getResumen(id_empleado);
    getIO().to('admins').emit('solicitud:nueva', {
      id_solicitud: resultado.id_solicitud, folio_solicitud: resultado.folio_solicitud,
      id_empleado, prioridad, total_insumos: insumos.length,
      nombre_empleado: emp.nombre_empleado, departamento: emp.nombre_puesto,
    });
  } catch (err) {
    console.error('[asistente solicitud:nueva]', err.message);
  }
  return resultado;
}

/**
 * tickets-controller.js
 *
 * Controlador que gestiona el ciclo de vida completo de los tickets de soporte
 * tecnico dentro del sistema HelpDesk.
 *
 * Funciones exportadas:
 *
 *   crearTicket
 *     Crea un nuevo ticket con los datos del formulario. Si se adjuntaron
 *     archivos de evidencia, los mueve del directorio temporal al directorio
 *     definitivo nombrado con el folio del ticket. Invalida la cache de metricas
 *     y emite los eventos "ticket:confirmado" al empleado y "ticket:nuevo" a los
 *     admins por Socket.io.
 *
 *   getTicketById
 *     Retorna el detalle completo de un ticket. Verifica que el solicitante sea
 *     el dueno del ticket o un administrador antes de responder.
 *
 *   getTicketByFolio
 *     Igual que getTicketById pero busca por folio en lugar de id numerico.
 *     Tambien retorna la lista de nombres de archivos de evidencia del ticket.
 *     Usado por las paginas de impresion PDF.
 *
 *   getTicketsByEmpleado
 *     Retorna el historial paginado de tickets de un empleado especifico.
 *     Acepta filtros de estatus, prioridad, categoria y busqueda por texto.
 *
 *   actualizarTicket
 *     Cambia el estatus, comentarios y tecnico asignado de un ticket.
 *     Invalida la cache de metricas y rendimiento. Emite "ticket:en_atencion"
 *     cuando el estatus pasa a "En proceso" con tecnico asignado, o
 *     "ticket:actualizado" cuando se cierra como Resuelto o No Resuelto.
 *
 *   calificarTicket
 *     Guarda la calificacion (1 a 5) del empleado sobre la atencion recibida.
 *     Solo el dueno del ticket puede calificar. Emite "ticket:calificado" a admins.
 *
 *   editarTicketUsuario
 *     Permite al empleado editar titulo, descripcion, prioridad y categoria
 *     de su propio ticket mientras este en estado "En proceso".
 *
 *   cancelarTicket
 *     Cancela un ticket. Solo el dueno puede cancelar y solo si esta En proceso.
 *     Emite "ticket:actualizado" con estatus "Cancelado" al empleado y a admins.
 *
 *   agregarImagenesTicket
 *     Agrega nuevas imagenes de evidencia a un ticket existente.
 *     Limita el total a 8 imagenes por ticket.
 *
 *   eliminarImagenTicket
 *     Elimina una imagen de evidencia especifica del disco.
 *
 *   getMetricas
 *     Retorna estadisticas del dashboard: promedio de horas de resolucion,
 *     tickets por departamento y tendencia mensual de los ultimos 6 meses.
 *
 *   getReporte
 *     Retorna tickets filtrados por rango de fechas y filtros opcionales
 *     para exportacion a PDF o Excel.
 *
 *   getRendimientoTecnicos
 *     Retorna metricas de desempeno por tecnico: tickets atendidos, resueltos,
 *     tiempo promedio, calificacion promedio y porcentaje resueltos a tiempo.
 *
 *   getAllTickets
 *     Retorna todos los tickets paginados con filtros multiples.
 *     Solo para administradores.
 *
 *   getAdmins
 *     Retorna la lista de empleados con rol administrador activos.
 *     Se usa en el formulario de asignacion de tecnico.
 *
 *   getHistorialTicket
 *     Retorna el historial de cambios de un ticket (tabla ticket_historial).
 *     Retorna arreglo vacio si la tabla no existe aun.
 *
 *   getTicketByFolio
 *     Busca un ticket por su folio e incluye las imagenes de evidencia.
 *     Usado por las paginas de impresion.
 *
 * @module server/controllers/tickets-controller
 * @requires ../services/ticket.js
 * @requires ../services/empleado.js
 * @requires ../config/socket-instance.js
 * @requires path
 * @requires fs
 * @requires ../middlewares/security.js
 * @requires ../middlewares/upload-evidencias.js
 * @requires ../config/db.js
 * @requires ../config/cache.js
 * @exports getHistorialTicket
 * @exports getTicketByFolio
 * @exports getTicketById
 * @exports crearTicket
 * @exports getImagenesTicket
 * @exports getTicketsByEmpleado
 * @exports actualizarTicket
 * @exports calificarTicket
 * @exports editarTicketUsuario
 * @exports agregarImagenesTicket
 * @exports eliminarImagenTicket
 * @exports cancelarTicket
 * @exports getAdmins
 * @exports getReporte
 * @exports getMetricas
 * @exports getRendimientoTecnicos
 * @exports getAllTickets
 */
import Ticket   from '../services/ticket.js';
import Empleado from '../services/empleado.js';
import { getIO } from '../config/socket-instance.js';
import fs       from "fs";
import pool from '../config/db.js';
import { cache } from '../config/cache.js';
import Indicadores from '../services/indicadores.js';
import Evidencia, { MAX_EVIDENCIAS } from '../services/evidencia.js';

export const getHistorialTicket = async (req, res) => {
  try {
    const id_ticket = parseInt(req.params.id_ticket);
    if (isNaN(id_ticket)) return res.status(400).json({ error: "ID inválido" });
    const ticket = await Ticket.getById(id_ticket);
    if (!ticket) return res.status(404).json({ error: "Ticket no encontrado" });
    const { id_rol, id_empleado } = req.usuario;
    if (id_rol !== 1 && ticket.id_empleado !== id_empleado)
      return res.status(403).json({ error: "Acceso no autorizado" });
    /* v2: el historial de tickets vive en `bitacora` (entidad 'ticket'). La API
       sigue entregando id_historial / campo_cambiado / fecha_cambio. */
    try {
      const [rows] = await pool.query(
        `SELECT h.id_bitacora AS id_historial, h.campo AS campo_cambiado,
                h.valor_anterior, h.valor_nuevo,
                h.fecha AS fecha_cambio,
                TRIM(CONCAT(e.nombre,' ',e.ap_paterno)) AS nombre_empleado
         FROM bitacora h
         JOIN empleado e ON h.id_empleado = e.id_empleado
         WHERE h.entidad = 'ticket' AND h.id_registro = ?
         ORDER BY h.fecha ASC, h.id_bitacora ASC`,
        [id_ticket]
      );
      res.json(rows);
    } catch (err) {
      console.warn("[getHistorialTicket]", err.message);
      res.json([]);
    }
  } catch (err) {
    console.error("[getHistorialTicket]", err.message);
    res.status(500).json({ error: "Error al obtener historial" });
  }
};

export const getTicketByFolio = async (req, res) => {
  try {
    const folio = req.params.folio?.trim().toUpperCase();
    if (!folio) return res.status(400).json({ error: "Folio inválido" });

    const [rows] = await pool.query(
      `SELECT t.*,
              CONCAT(e.nombre,' ',e.ap_paterno,' ',IFNULL(e.ap_materno,'')) AS nombre_empleado,
              d.nombre_puesto,
              c.nombre_categoria,
              s.nombre_sucursal,
              TRIM(CONCAT(tec.nombre,' ',tec.ap_paterno,IF(tec.ap_materno IS NOT NULL AND tec.ap_materno != '',CONCAT(' ',tec.ap_materno),''))) AS resuelto_por
       FROM ticket t
       JOIN empleado e      ON t.id_empleado    = e.id_empleado
       JOIN puesto d  ON e.id_puesto = d.id_puesto
       JOIN categoria c     ON t.id_categoria   = c.id_categoria
       LEFT JOIN sucursal s  ON e.id_sucursal    = s.id_sucursal
       LEFT JOIN empleado tec ON tec.id_empleado = t.id_tecnico
       WHERE t.folio_ticket = ? LIMIT 1`,
      [folio]
    );
    if (!rows[0]) return res.status(404).json({ error: "Ticket no encontrado" });
    const ticket = rows[0];

    const { id_rol, id_empleado } = req.usuario;
    if (id_rol !== 1 && ticket.id_empleado !== id_empleado)
      return res.status(403).json({ error: "Acceso no autorizado" });

    // Fotos del reporte y foto de la solución del técnico, por separado.
    const imagenes = await Evidencia.listar(ticket.id_ticket, "incidencia");
    const imagenes_solucion = await Evidencia.listar(ticket.id_ticket, "solucion");
    res.json({ ...ticket, imagenes, imagenes_solucion });
  } catch (err) {
    console.error("[getTicketByFolio]", err.message);
    res.status(500).json({ error: "Error al obtener ticket" });
  }
};

export const getTicketById = async (req, res) => {
  try {
    const id_ticket = parseInt(req.params.id_ticket);
    if (isNaN(id_ticket)) return res.status(400).json({ error: "ID inválido" });
    const ticket = await Ticket.getById(id_ticket);
    if (!ticket) return res.status(404).json({ error: "Ticket no encontrado" });
    const { id_rol, id_empleado } = req.usuario;
    if (id_rol !== 1 && ticket.id_empleado !== id_empleado)
      return res.status(403).json({ error: "Acceso no autorizado" });
    res.json(ticket);
  } catch (err) {
    console.error("[getTicketById]", err.message);
    res.status(500).json({ error: "Error al obtener ticket" });
  }
};

export const crearTicket = async (req, res) => {
  try {
    const titulo       = req.body?.titulo;
    const descripcion  = req.body?.descripcion;
    const prioridad    = req.body?.prioridad;
    const id_categoria = req.body?.id_categoria;
    const id_empleado  = req.usuario?.id_empleado;

    if (!titulo || !descripcion || !prioridad || !id_empleado || !id_categoria)
      return res.status(400).json({ error: "Todos los campos son requeridos" });

    const ticket = await Ticket.crear({
      titulo, descripcion, prioridad,
      id_empleado:  parseInt(id_empleado),
      id_categoria: parseInt(id_categoria),
    });

    const guardadas = await Evidencia.guardar({
      id_ticket: ticket.id_ticket, folio: ticket.folio_ticket,
      archivos: req.files || [], id_subio: parseInt(id_empleado),
    });

    // Invalidar caché de métricas al crear ticket nuevo
    cache.del("metricas:dashboard");

    const emp = await Empleado.getResumen(parseInt(id_empleado));

    res.status(201).json({ ok: true, ...ticket, imagenes: guardadas.length });

    try {
      getIO().to(`empleado_${parseInt(id_empleado)}`).emit("ticket:confirmado", {
        id_ticket:    ticket.id_ticket,
        folio_ticket: ticket.folio_ticket,
        titulo,
        prioridad,
      });
    } catch {}
    try {
      getIO().to("admins").emit("ticket:nuevo", {
        id_ticket:       ticket.id_ticket,
        folio_ticket:    ticket.folio_ticket,
        titulo,
        prioridad,
        id_empleado:     parseInt(id_empleado),
        nombre_empleado: emp.nombre_empleado,
        departamento:    emp.nombre_puesto,
      });
    } catch (emitErr) { console.error("[emit ticket:nuevo]", emitErr.message); }
  } catch (err) {
    console.error("[crearTicket]", err.message);
    res.status(500).json({ error: "Error al crear el ticket" });
  }
};

export const getImagenesTicket = async (req, res) => {
  try {
    const { id_ticket } = req.params;
    const idTicket = parseInt(id_ticket);
    if (isNaN(idTicket)) return res.json([]);
    const ticket = await Ticket.getFolioById(idTicket);
    if (!ticket) return res.json([]);

    const { id_rol, id_empleado } = req.usuario;
    if (id_rol !== 1) {
      const [ownerRows] = await pool.query(
        "SELECT id_empleado FROM ticket WHERE id_ticket = ? LIMIT 1", [idTicket]
      );
      if (!ownerRows[0] || ownerRows[0].id_empleado !== id_empleado)
        return res.status(403).json({ error: "Acceso no autorizado" });
    }

    const tipo = req.query?.tipo === "solucion" || req.query?.tipo === "incidencia" ? req.query.tipo : null;
    res.json(await Evidencia.listar(idTicket, tipo));
  } catch (err) {
    console.error("[getImagenesTicket]", err.message);
    res.status(500).json({ error: "Error al obtener imágenes" });
  }
};

/** GET /api/tickets/empleado/:id_empleado/resumen — totales del historial (dueño o admin). */
export const getResumenEmpleado = async (req, res) => {
  const idParam = parseInt(req.params.id_empleado, 10);
  if (isNaN(idParam)) return res.status(400).json({ error: "ID inválido" });
  if (req.usuario.id_rol !== 1 && req.usuario.id_empleado !== idParam)
    return res.status(403).json({ error: "Acceso no autorizado" });
  try {
    res.json(await Ticket.getResumenEmpleado(idParam));
  } catch (err) {
    console.error("[getResumenEmpleado]", err.message);
    res.status(500).json({ error: "Error al obtener el resumen" });
  }
};

export const getTicketsByEmpleado = async (req, res) => {
  try {
    const idParam = parseInt(req.params.id_empleado, 10);
    if (isNaN(idParam)) return res.status(400).json({ error: "ID inválido" });
    if (req.usuario.id_rol !== 1 && req.usuario.id_empleado !== idParam)
      return res.status(403).json({ error: "Acceso no autorizado" });
    const limit    = Math.min(parseInt(req.query.limit) || 50, 200);
    const page      = Math.max(parseInt(req.query.page)  || 1, 1);
    const offset    = (page - 1) * limit;
    const { estatus, prioridad, categoria, q } = req.query;
    const { rows, total } = await Ticket.getByEmpleado(idParam, { limit, offset, estatus, prioridad, categoria, q });
    res.json({ data: rows, total, page, limit, pages: Math.ceil(total / limit) });
  } catch (err) {
    console.error("[getTicketsByEmpleado]", err.message);
    res.status(500).json({ error: "Error al obtener tickets" });
  }
};

export const actualizarTicket = async (req, res) => {
  try {
    const id_ticket = parseInt(req.params.id_ticket);
    if (isNaN(id_ticket)) return res.status(400).json({ error: "ID inválido" });
    const estatus         = req.body?.estatus;
    const comentarios     = req.body?.comentarios ?? null;
    const id_resuelto_por = (req.body?.id_resuelto_por !== undefined && req.body?.id_resuelto_por !== null)
      ? parseInt(req.body.id_resuelto_por)
      : null;
    if (!estatus) return res.status(400).json({ error: "El estatus es requerido" });

    let updated;
    try {
      updated = await Ticket.actualizar(id_ticket, {
        comentarios,
        estatus,
        id_resuelto_por,
        actor: req.usuario?.id_empleado ?? null,
      });
    } catch (err) {
      if (err.status === 409) return res.status(409).json({ error: err.message });
      throw err;
    }
    if (!updated) return res.status(404).json({ error: "Ticket no encontrado" });

    // Invalidar caché de métricas y rendimiento al cambiar estatus
    cache.del("metricas:dashboard");
    cache.delByPrefix("rendimiento:");

    const [rows] = await pool.query(
      `SELECT t.id_empleado, t.titulo, t.folio_ticket,
              TRIM(CONCAT(e.nombre,' ',e.ap_paterno,IF(e.ap_materno IS NOT NULL AND e.ap_materno != '',CONCAT(' ',e.ap_materno),''))) AS nombre_empleado,
              e.email AS email_empleado,
              TRIM(CONCAT(tec.nombre,' ',tec.ap_paterno,IF(tec.ap_materno IS NOT NULL AND tec.ap_materno != '',CONCAT(' ',tec.ap_materno),''))) AS nombre_tecnico
       FROM ticket t
       JOIN empleado e ON t.id_empleado = e.id_empleado
       LEFT JOIN empleado tec ON tec.id_empleado = t.id_tecnico
       WHERE t.id_ticket = ? LIMIT 1`,
      [id_ticket]
    );
    const t = rows[0];
    if (t) {
      try {
        const io = getIO();
        const payload = {
          id_ticket,
          folio_ticket:   t.folio_ticket,
          titulo:         t.titulo,
          estatus,
          fecha_resuelto: updated.fecha_resuelto ?? null,
          resuelto_por:   updated.resuelto_por   ?? null,
          nombre_tecnico: t.nombre_tecnico        ?? null,
        };
        const actorId = req.usuario?.id_empleado;
        if (estatus === "Resuelto" || estatus === "No Resuelto") {
          io.to(`empleado_${t.id_empleado}`).emit("ticket:actualizado", payload);
          io.to("admins").emit("ticket:actualizado", { ...payload, id_actor: actorId });
        } else if (estatus === "En proceso") {
          const adminId     = id_resuelto_por || actorId;
          const nombreAdmin = await Empleado.getNombre(adminId);
          const payloadAtencion = {
            id_ticket,
            folio_ticket:   t.folio_ticket,
            titulo:         t.titulo,
            nombre_tecnico: nombreAdmin,
            estatus,
            id_actor:       actorId,
          };
          io.to(`empleado_${t.id_empleado}`).emit("ticket:en_atencion", payloadAtencion);
          io.to("admins").emit("ticket:en_atencion", payloadAtencion);
        }
      } catch (emitErr) { console.error("[emit ticket:actualizado]", emitErr.message); }
    }

    res.json({ ok: true, estatus: updated.estatus, fecha_resuelto: updated.fecha_resuelto ?? null, resuelto_por: updated.resuelto_por ?? null });
  } catch (err) {
    console.error("[actualizarTicket]", err.message);
    res.status(500).json({ error: "Error al actualizar el ticket" });
  }
};

export const calificarTicket = async (req, res) => {
  try {
    const id_ticket    = parseInt(req.params.id_ticket);
    const calificacion = parseInt(req.body?.calificacion);
    if (isNaN(id_ticket) || isNaN(calificacion) || calificacion < 1 || calificacion > 5)
      return res.status(400).json({ error: "Datos inválidos" });

    const [ownerRows] = await pool.query(
      "SELECT id_ticket, folio_ticket, id_empleado FROM ticket WHERE id_ticket = ? LIMIT 1", [id_ticket]
    );
    if (!ownerRows[0]) return res.status(404).json({ error: "Ticket no encontrado" });
    if (ownerRows[0].id_empleado !== req.usuario.id_empleado)
      return res.status(403).json({ error: "No puedes calificar el ticket de otro usuario" });

    const ok = await Ticket.guardarCalificacion(id_ticket, calificacion);
    if (ok === null || !ok) return res.status(404).json({ error: "Ticket no encontrado" });

    const emp = await Empleado.getResumen(ownerRows[0].id_empleado);
    try {
      getIO().to("admins").emit("ticket:calificado", {
        id_ticket,
        folio_ticket:    ownerRows[0].folio_ticket,
        nombre_empleado: emp.nombre_empleado,
        calificacion,
      });
    } catch (emitErr) { console.error("[emit ticket:calificado]", emitErr.message); }

    res.json({ ok: true });
  } catch (err) {
    console.error("[calificarTicket]", err.message);
    const status = err.status === 409 ? 409 : err.status === 400 ? 400 : 500;
    res.status(status).json({ error: err.status ? err.message : "Error al guardar calificación" });
  }
};

export const editarTicketUsuario = async (req, res) => {
  try {
    const id_ticket = parseInt(req.params.id_ticket);
    if (isNaN(id_ticket)) return res.status(400).json({ error: "ID inválido" });
    const { titulo, descripcion, prioridad, id_categoria, estatus, comentarios } = req.body;
    if (!titulo || !descripcion || !prioridad || !id_categoria)
      return res.status(400).json({ error: "Todos los campos son requeridos" });
    const [ownerRows] = await pool.query(
      "SELECT id_empleado FROM ticket WHERE id_ticket = ? LIMIT 1", [id_ticket]
    );
    if (!ownerRows[0]) return res.status(404).json({ error: "Ticket no encontrado" });
    if (req.usuario.id_rol !== 1 && ownerRows[0].id_empleado !== req.usuario.id_empleado)
      return res.status(403).json({ error: "No puedes editar el ticket de otro usuario" });
    const ESTATUS_EDITABLES_USUARIO = new Set(["En proceso"]);
    const estatusFinal = estatus && ESTATUS_EDITABLES_USUARIO.has(estatus) ? estatus : undefined;
    const ok = await Ticket.editarPorUsuario(id_ticket, {
      titulo, descripcion, prioridad,
      id_categoria: parseInt(id_categoria),
      estatus:      estatusFinal,
      comentarios:  comentarios !== undefined ? comentarios : undefined,
      actor:        req.usuario?.id_empleado ?? null,
    });
    if (!ok) return res.status(404).json({ error: "Ticket no encontrado o ya está cerrado" });
    res.json({ ok: true });
  } catch (err) {
    console.error("[editarTicketUsuario]", err.message);
    res.status(500).json({ error: "Error al editar el ticket" });
  }
};

export const agregarImagenesTicket = async (req, res) => {
  try {
    const idTicket = parseInt(req.params.id_ticket);
    if (isNaN(idTicket)) return res.status(400).json({ error: "ID inválido" });
    const ticket = await Ticket.getFolioById(idTicket);
    if (!ticket) return res.status(404).json({ error: "Ticket no encontrado" });
    const { id_rol, id_empleado } = req.usuario;
    // Foto de la solución: solo la sube un técnico (administrador). El dueño del
    // ticket sí puede verla después, pero no subirla.
    const tipo = req.query?.tipo === "solucion" ? "solucion" : "incidencia";
    if (tipo === "solucion" && id_rol !== 1)
      return res.status(403).json({ error: "Solo un técnico puede subir la foto de la solución" });
    if (id_rol !== 1) {
      const [ownerRows] = await pool.query("SELECT id_empleado FROM ticket WHERE id_ticket = ? LIMIT 1", [idTicket]);
      if (!ownerRows[0] || ownerRows[0].id_empleado !== id_empleado)
        return res.status(403).json({ error: "Acceso no autorizado" });
    }
    const archivos = req.files || [];
    if (archivos.length === 0) return res.status(400).json({ error: "No se recibieron imágenes" });
    // El límite de MAX_EVIDENCIAS es por tipo: la solución no compite con las fotos del reporte.
    const existentes = await Evidencia.contar(idTicket, tipo);
    if (existentes + archivos.length > MAX_EVIDENCIAS) {
      // Limpiar archivos subidos antes de rechazar
      archivos.forEach(f => { try { fs.unlinkSync(f.path); } catch {} });
      return res.status(400).json({ error: `El ticket ya tiene ${existentes} imagen(es). Solo se permiten ${MAX_EVIDENCIAS} en total.` });
    }
    await Evidencia.guardar({ id_ticket: idTicket, folio: ticket.folio_ticket, archivos, id_subio: id_empleado, tipo });
    res.json({ ok: true, agregadas: archivos.length });
  } catch (err) {
    console.error("[agregarImagenesTicket]", err.message);
    res.status(500).json({ error: "Error al agregar imágenes" });
  }
};

export const eliminarImagenTicket = async (req, res) => {
  try {
    const idTicket = parseInt(req.params.id_ticket);
    const nombre   = req.params.nombre;
    if (isNaN(idTicket) || !nombre) return res.status(400).json({ error: "Datos inválidos" });
    const ticket = await Ticket.getFolioById(idTicket);
    if (!ticket) return res.status(404).json({ error: "Ticket no encontrado" });
    const { id_rol, id_empleado } = req.usuario;
    if (id_rol !== 1) {
      const [ownerRows] = await pool.query("SELECT id_empleado FROM ticket WHERE id_ticket = ? LIMIT 1", [idTicket]);
      if (!ownerRows[0] || ownerRows[0].id_empleado !== id_empleado)
        return res.status(403).json({ error: "Acceso no autorizado" });
    }
    const borrada = await Evidencia.eliminar({ id_ticket: idTicket, folio: ticket.folio_ticket, nombre });
    if (!borrada) return res.status(404).json({ error: "Imagen no encontrada" });
    res.json({ ok: true });
  } catch (err) {
    console.error("[eliminarImagenTicket]", err.message);
    res.status(500).json({ error: "Error al eliminar imagen" });
  }
};

export const cancelarTicket = async (req, res) => {
  try {
    const id_ticket   = parseInt(req.params.id_ticket);
    const id_empleado = req.usuario.id_empleado;
    if (isNaN(id_ticket)) return res.status(400).json({ error: "ID inválido" });
    const result = await Ticket.cancelar(id_ticket, id_empleado);
    if (result.error === "not_found")   return res.status(404).json({ error: "Ticket no encontrado" });
    if (result.error === "forbidden")   return res.status(403).json({ error: "No puedes cancelar el ticket de otro usuario" });
    if (result.error === "not_allowed") return res.status(409).json({ error: "Solo se pueden cancelar tickets En proceso" });

    cache.del("metricas:dashboard");

    try {
      const [rows] = await pool.query(
        "SELECT folio_ticket, titulo, id_empleado FROM ticket WHERE id_ticket = ? LIMIT 1",
        [id_ticket]
      );
      const t = rows[0];
      if (t) {
        const actorId = req.usuario?.id_empleado;
        // Si lo canceló el propio dueño no se le avisa a sí mismo (ya lo sabe).
        if (Number(actorId) !== Number(t.id_empleado)) {
          getIO().to(`empleado_${t.id_empleado}`).emit("ticket:actualizado", {
            id_ticket, folio_ticket: t.folio_ticket, titulo: t.titulo, estatus: "Cancelado",
          });
        }
        getIO().to("admins").emit("ticket:actualizado", {
          id_ticket, folio_ticket: t.folio_ticket, titulo: t.titulo, estatus: "Cancelado", id_actor: actorId,
        });
      }
    } catch {}
    res.json({ ok: true });
  } catch (err) {
    console.error("[cancelarTicket]", err.message);
    res.status(500).json({ error: "Error al cancelar el ticket" });
  }
};

export const getAdmins = async (req, res) => {
  try {
    const rows = await Ticket.getAdmins();
    res.json(rows);
  } catch (err) {
    console.error("[getAdmins]", err.message);
    res.status(500).json({ error: "Error al obtener admins" });
  }
};

export const getReporte = async (req, res) => {
  try {
    const { fecha_inicio, fecha_fin, id_tecnico, estatus, prioridad, usuario, area, sucursal, q } = req.query;
    if (!fecha_inicio || !fecha_fin) return res.status(400).json({ error: "fecha_inicio y fecha_fin son requeridos" });
    const rows = await Ticket.getReporte({
      fecha_inicio, fecha_fin,
      id_tecnico: id_tecnico && id_tecnico !== "todos" ? parseInt(id_tecnico) : null,
      estatus, prioridad, usuario, area, sucursal, q,
    });
    res.json(rows);
  } catch (err) {
    console.error("[getReporte]", err.message);
    res.status(500).json({ error: "Error al generar reporte" });
  }
};

/** GET /api/tickets/monitor — indicadores en vivo para el monitor (solo admin). */
export const getMonitor = async (req, res) => {
  try {
    res.json(await Ticket.getMonitor());
  } catch (err) {
    console.error("[getMonitor]", err.message);
    res.status(500).json({ error: "Error al obtener el monitor" });
  }
};

export const getMetricas = async (req, res) => {
  try {
    const data = await Ticket.getMetricas();
    res.json(data);
  } catch (err) {
    console.error("[getMetricas]", err.message);
    res.status(500).json({ error: "Error al obtener métricas" });
  }
};

export const getRendimientoTecnicos = async (req, res) => {
  try {
    const { fecha_inicio, fecha_fin } = req.query;
    const rows = await Ticket.getRendimientoTecnicos({ fecha_inicio, fecha_fin });
    res.json(rows);
  } catch (err) {
    console.error("[getRendimientoTecnicos]", err.message);
    res.status(500).json({ error: "Error al obtener rendimiento de técnicos" });
  }
};

export const getAllTickets = async (req, res) => {
  try {
    const q = req.queryValidado ?? req.query;
    const limit  = Math.min(parseInt(q.limit)  || 100, 10000);
    const page   = Math.max(parseInt(q.page)   || 1,   1);
    const offset = (page - 1) * limit;
    const { estatus, prioridad, q: busqueda, fecha_inicio, fecha_fin, tecnico, usuario, area, sucursal } = q;
    const { rows, total } = await Ticket.getAll({ limit, offset, estatus, prioridad, q: busqueda, fecha_inicio, fecha_fin, tecnico, usuario, area, sucursal });
    res.json({ data: rows, total, page, limit, pages: Math.ceil(total / limit) });
  } catch (err) {
    console.error("[getAllTickets]", err.message);
    res.status(500).json({ error: "Error al obtener tickets" });
  }
};

/**
 * getIndicadoresMensuales
 * GET /api/tickets/indicadores?mes=AAAA-MM   (solo admin)
 * Indicadores del mes y su tendencia de 12 meses para el reporte a dirección
 * (ver services/indicadores.js). Sin `mes` usa el mes en curso.
 */
export const getIndicadoresMensuales = async (req, res) => {
  const hoy = new Date();
  const mes = String(req.query.mes || `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, "0")}`);
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes))
    return res.status(400).json({ error: "Elige un mes válido" });
  // Es un informe mensual: se recalcula cada 5 min como máximo. Sin esto cada
  // visita al tablero repetía ~12 consultas con la vista de salidas.
  const clave = `indicadores:${mes}`;
  try {
    const guardado = cache.get(clave);
    if (guardado) return res.json(guardado);
    const datos = await Indicadores.mensual(mes);
    cache.set(clave, datos, 5 * 60 * 1000);
    res.json(datos);
  } catch (err) {
    console.error("[indicadores]", err.message);
    res.status(500).json({ error: "Error al calcular los indicadores" });
  }
};

/**
 * reabrirTicket
 *   PATCH /:id_ticket/reabrir   body: { motivo? }
 *   Solo el dueño, desde "Resuelto" o "No Resuelto". El ticket vuelve a "En proceso" con su historial.
 */
export const reabrirTicket = async (req, res) => {
  try {
    const id_ticket = parseInt(req.params.id_ticket);
    if (isNaN(id_ticket)) return res.status(400).json({ error: "ID inválido" });
    const motivo = String(req.body?.motivo ?? "").trim().slice(0, 500) || null;
    const r = await Ticket.reabrir(id_ticket, req.usuario.id_empleado, motivo);
    if (r.error === "not_found")   return res.status(404).json({ error: "Ticket no encontrado" });
    if (r.error === "forbidden")   return res.status(403).json({ error: "No puedes reabrir el ticket de otro usuario" });
    if (r.error === "not_allowed") return res.status(409).json({ error: "Solo se pueden reabrir tickets resueltos o no resueltos" });

    cache.del("metricas:dashboard");
    try {
      getIO().to("admins").emit("ticket:actualizado", {
        id_ticket, folio_ticket: r.ticket.folio_ticket, titulo: r.ticket.titulo,
        estatus: "En proceso", reabierto: true, id_actor: req.usuario.id_empleado,
      });
    } catch {}
    res.json({ ok: true, estatus: "En proceso", folio_ticket: r.ticket.folio_ticket });
  } catch (err) {
    console.error("[reabrirTicket]", err.message);
    res.status(500).json({ error: "No se pudo reabrir el ticket" });
  }
};

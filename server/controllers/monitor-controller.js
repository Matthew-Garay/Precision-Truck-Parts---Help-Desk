/**
 * monitor-controller.js — Entrega el estado del sistema al Monitor HelpDesk.
 *
 * Solo orquesta: la telemetría vive en services/monitorService.js y los
 * contadores en services/telemetria.js. Aquí solo se traduce el resultado a
 * una respuesta HTTP y se controlan los errores.
 *
 * @module server/controllers/monitor-controller
 * @exports getEstadoSistema
 */
import { estadoSistema } from "../services/monitorService.js";

/**
 * GET /api/monitor/sistema (solo administradores; la autenticación va en la ruta).
 * Responde 200 con el estado completo. Las secciones que fallan llegan con
 * { error } dentro del propio JSON, así que un fallo parcial no tumba la respuesta.
 */
export const getEstadoSistema = async (_req, res) => {
  try {
    res.json(await estadoSistema());
  } catch (err) {
    console.error("[monitor] Error al obtener el estado del sistema:", err);
    res.status(500).json({ error: "No se pudo consultar el estado del sistema" });
  }
};

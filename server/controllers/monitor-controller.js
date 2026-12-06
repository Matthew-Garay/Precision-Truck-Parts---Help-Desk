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
import { serie } from "../services/historial.js";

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

/**
 * GET /api/monitor/historial?rango=1h|24h (solo administradores).
 * 1h: muestras de 1 minuto; 24h (por defecto): promedios de 5 minutos.
 */
export const getHistorial = (req, res) => {
  const rango = req.query?.rango ?? "24h";
  if (rango !== "1h" && rango !== "24h") return res.status(400).json({ error: "rango debe ser 1h o 24h" });
  res.json({ rango, muestras: serie(rango) });
};

/**
 * asistente-routes.js — Asistente de pasos para resolver problemas.
 *
 *   POST /api/asistente/pasos   body: { problema, historial? }   (autenticado)
 *     historial: [{ rol: "usuario" | "asistente", texto }], solo contexto de la conversación
 *   Respuesta: { pasos, generico, fuentes: [{ id, titulo, tipo }] }
 *   Si pide crear un ticket: { tipo: "ticket", borrador: { titulo, descripcion, prioridad, id_categoria }, categorias }
 *   (no crea nada: la persona confirma con POST /api/tickets)
 *
 * @module server/routes/asistente-routes
 * @exports router (default)
 */
import { Router } from "express";
import { requireAuth } from '../middlewares/auth-middleware.js';
import { csrfProtection } from '../middlewares/security.js';
import { pasosParaProblema, borradorTicket } from '../services/asistente.js';
import { esPeticionDeTicket, dentroDeLimite } from '../utils/asistente-texto.js';

const router = Router();
router.use(csrfProtection);
router.use(requireAuth);

const MAX_PROBLEMA = 500;

router.post("/pasos", async (req, res) => {
  const problema = String(req.body?.problema ?? "").trim();
  if (problema.length < 5) return res.status(400).json({ error: "Describe el problema con al menos 5 caracteres." });
  if (problema.length > MAX_PROBLEMA) return res.status(400).json({ error: `El texto no puede pasar de ${MAX_PROBLEMA} caracteres.` });
  const historial = Array.isArray(req.body?.historial) ? req.body.historial.slice(-20) : [];
  try {
    const esAdmin = req.usuario?.id_rol === 1;
    // "crea un ticket: ..." no pide pasos: se propone un ticket que la persona confirma en el chat.
    if (esPeticionDeTicket(problema)) {
      if (esAdmin) return res.status(403).json({ error: "Los administradores no crean tickets: asígnalos desde Incidencias." });
      if (!dentroDeLimite(req.usuario?.id_empleado)) return res.status(429).json({ error: "Llegaste al límite de consultas por hora. Intenta más tarde." });
      return res.json({ tipo: "ticket", ...(await borradorTicket(problema)) });
    }
    const r = await pasosParaProblema(problema, req.usuario?.id_empleado, historial, { esAdmin });
    res.json(r);
  } catch (e) {
    const codigo = e.codigo || 500;
    if (codigo === 500) console.error("[asistente]", e.message);
    res.status(codigo).json({ error: codigo === 500 ? "No se pudieron generar los pasos. Intenta más tarde." : e.message });
  }
});

export default router;

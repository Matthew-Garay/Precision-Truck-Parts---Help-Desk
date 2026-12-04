/**
 * monitor-routes.js
 *
 * Define las rutas del prefijo /api/monitor. Solo administradores.
 *
 * Rutas:
 *
 *   GET /sistema
 *     Estado completo del sistema para el Monitor HelpDesk (servicios, recursos,
 *     base de datos, sockets, HTTP, correo, storage, operación y eventos).
 *
 * @module server/routes/monitor-routes
 * @requires express
 * @requires ../middlewares/auth-middleware.js
 * @requires ../controllers/monitor-controller.js
 * @exports router (default)
 */
import { Router } from "express";
import { requireAuth, requireAdmin } from '../middlewares/auth-middleware.js';
import { getEstadoSistema } from '../controllers/monitor-controller.js';

const router = Router();

// requireAuth debe ir antes que requireAdmin: este último lee req.usuario.
router.use(requireAuth);
router.use(requireAdmin);
router.get("/sistema", getEstadoSistema);

export default router;

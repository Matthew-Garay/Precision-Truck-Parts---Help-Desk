/**
 * solicitudes-routes.js
 *
 * Define todas las rutas del prefijo /api/solicitudes.
 * Aplica csrfProtection y requireAuth a todo el router.
 *
 * IMPORTANTE: Las rutas con paths fijos (como /reporte, /insumos, /inventario)
 * se declaran ANTES de las rutas dinamicas (/:id) para que Express no las
 * interprete como si el segmento fuera un id numerico.
 *
 * Rutas exclusivas de administrador (requireAdmin):
 *
 *   GET    /reporte              - solicitudes filtradas por rango de fechas para exportar
 *   GET    /                     - listado paginado de todas las solicitudes
 *   POST   /insumos              - crear nuevo insumo en el inventario
 *   PUT    /insumos/:id          - actualizar datos de un insumo
 *   DELETE /insumos/:id          - eliminar un insumo (falla si tiene solicitudes activas)
 *   PATCH  /:id/estatus          - cambiar estatus de una solicitud (descuenta stock si Resuelto)
 *   PATCH  /:id/items            - guardar aprobacion y cantidad aceptada por item
 *   PATCH  /:id/ruta             - guardar la ruta del material (origen -> destino)
 *   GET    /pendientes           - solicitudes sin cerrar ordenadas por prioridad
 *
 *   Entradas de material (tabla movimiento_inventario):
 *   POST   /insumos/:id/entrada  - registrar ENTRADA de material (suma stock)
 *   GET    /movimientos          - movimientos filtrables (admin)
 *   GET    /insumos/:id/movimientos - movimientos de un insumo
 *   GET    /:id/movimientos      - salidas generadas por una solicitud (admin)
 *
 * Rutas de usuario autenticado:
 *
 *   GET  /insumos/stock-bajo     - insumos con stock <= STOCK_BAJO (utils/stock.js)
 *   GET  /insumos                - insumos disponibles (stock > 0)
 *   GET  /inventario             - todos los insumos sin filtro
 *   GET  /empleado/:id_empleado  - historial de solicitudes de un empleado
 *   POST /                       - crear nueva solicitud
 *                                  Rate limit: 20 por hora por IP
 *   GET  /:id                    - detalle de una solicitud especifica
 *
 * @module server/routes/solicitudes-routes
 * @requires express
 * @requires express-rate-limit
 * @requires ../middlewares/security.js
 * @requires ../middlewares/auth-middleware.js
 * @requires ../middlewares/validate.js
 * @requires ../controllers/solicitudes-controller.js
 * @requires ../controllers/insumos-controller.js
 * @requires ../controllers/inventario-controller.js
 * @requires ../middlewares/upload-insumos.js
 * @exports router (default)
 */
import { Router } from "express";
import rateLimit from "express-rate-limit";
import { csrfProtection } from '../middlewares/security.js';
import { requireAuth, requireAdmin, requireSoporteOAdmin, requireOwnerOrAdmin } from '../middlewares/auth-middleware.js';
import { validate, schemaCrearSolicitud, schemaActualizarEstatusSolicitud, schemaInsumo, schemaActualizarInsumo, schemaEntradaInsumo, schemaSalidaInsumo, schemaItemsSolicitud, schemaRutaSolicitud, schemaObservacionSolicitud } from '../middlewares/validate.js';
import {
  crearSolicitud, getSolicitudesByEmpleado, getSolicitudById, getSolicitudByFolio,
  getAllSolicitudes, getSolicitudesPendientes, actualizarEstatusSolicitud, aprobarItemsSolicitud,
  getReporteSolicitudes, getMetricasSolicitudes, guardarRutaSolicitud, getMovimientosSolicitud,
  guardarObservacionSolicitud, cancelarSolicitud,
} from '../controllers/solicitudes-controller.js';
import {
  getInsumos, getInventario, getInsumosStockBajo, crearInsumo, actualizarInsumo,
  eliminarInsumo, cambiarActivoInsumo, cambiarVisiblePublico, getInsumosForUser, subirFotoInsumo,
  getUnidadesInsumo, activarControlSerie, desactivarControlSerie, actualizarUnidad,
} from '../controllers/insumos-controller.js';
import {
  registrarEntradaInsumo, editarEntrada, registrarSalidaInsumo, anularSalida, corregirFechaSalida, getCambiosSalida,
  getMovimientosInventario, getMovimientosInsumo, getSalidasMiSucursal, getReporteConsumo, getFrecuenciaConsumo,
} from '../controllers/inventario-controller.js';
import { uploadInsumo } from '../middlewares/upload-insumos.js';

const router = Router();
router.use(csrfProtection);
router.use(requireAuth);

// Rate limit para creación de solicitudes: máx 20 por hora
const solicitudLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Límite de solicitudes alcanzado. Intenta más tarde." },
});

// Middleware: solo el propio empleado o un admin puede ver sus solicitudes
// ── Rutas exclusivas de admin ─────────────────────────────────
// IMPORTANTE: registradas ANTES de las rutas dinámicas /:id
// para evitar que Express intercepte "/reporte" o "/" como si fueran un id.
router.get("/metricas",       requireAdmin, getMetricasSolicitudes);
router.get("/reporte",        requireAdmin, getReporteSolicitudes);
router.get("/",               requireAdmin, getAllSolicitudes);
router.post("/insumos",           requireAdmin, validate(schemaInsumo), crearInsumo);
router.put("/insumos/:id",        requireAdmin, validate(schemaActualizarInsumo), actualizarInsumo);
router.post("/insumos/:id/foto",  requireAdmin, ...uploadInsumo.single("foto"), subirFotoInsumo);
router.delete("/insumos/:id",     requireAdmin, eliminarInsumo);
router.patch("/insumos/:id/activo", requireAdmin, cambiarActivoInsumo);
router.patch("/insumos/:id/visible-publico",  requireAdmin, cambiarVisiblePublico);
// Piezas con número de serie (insumos controlados por pieza)
router.get("/insumos/:id/unidades",                    requireAdmin, getUnidadesInsumo);
router.post("/insumos/:id/unidades/activar",           requireAdmin, activarControlSerie);
router.post("/insumos/:id/unidades/desactivar",        requireAdmin, desactivarControlSerie);
router.patch("/insumos/:id/unidades/:idUnidad",        requireAdmin, actualizarUnidad);
// Salida interna manual — descuenta stock y deja el movimiento (uso interno)
router.post("/salidas", requireAdmin, validate(schemaSalidaInsumo), registrarSalidaInsumo);
// Anular una salida interna: regresa el stock y la marca como Anulada
router.post("/salidas/:id/anular", requireAdmin, anularSalida);
// Corregir la fecha de una salida (queda en el historial salida_cambio)
router.put("/salidas/:id/fecha", requireAdmin, corregirFechaSalida);
router.get("/salidas/:id/cambios", requireAdmin, getCambiosSalida);
// Reporte de consumo: insumos más usados, por área y por mes
router.get("/consumo", requireAdmin, getReporteConsumo);
// Cada cuánto se consume cada insumo por área / puesto / sucursal
router.get("/consumo/frecuencia", requireAdmin, getFrecuenciaConsumo);
// Entrada de material al inventario — suma stock y deja el movimiento
router.post("/insumos/:id/entrada", requireAdmin, validate(schemaEntradaInsumo), registrarEntradaInsumo);
router.get("/movimientos",        requireAdmin, getMovimientosInventario);
// Editar una entrada ya registrada: ajusta el kardex posterior y el stock
router.put("/movimientos/:id",    requireAdmin, validate(schemaEntradaInsumo), editarEntrada);
// Salidas de la sucursal del usuario autenticado (historial de insumos del rol Usuario)
router.get("/movimientos/mis-salidas", getSalidasMiSucursal);
router.patch("/:id/estatus",  requireAdmin, validate(schemaActualizarEstatusSolicitud), actualizarEstatusSolicitud);
router.patch("/:id/items",    requireAdmin, validate(schemaItemsSolicitud), aprobarItemsSolicitud);
// Observacion unica de Soporte Tecnico o Administracion sobre toda la solicitud.
// No usa requireAdmin: el personal de Soporte Tecnico tambien puede escribir.
// Antes que /:id/items por ser mas especifica; Express no lo confundiria con
// /:id/items porque el numero de segmentos es distinto.
router.patch("/:id/observacion", requireSoporteOAdmin, validate(schemaObservacionSolicitud), guardarObservacionSolicitud);
router.patch("/:id/ruta",     requireSoporteOAdmin, validate(schemaRutaSolicitud), guardarRutaSolicitud);
router.get("/:id/movimientos", requireAdmin, getMovimientosSolicitud);

// ── Rutas de usuario autenticado ──────────────────────────────
// Rutas con paths fijos van antes de /:id para evitar ambigüedad
router.get("/insumos/stock-bajo", requireAdmin, getInsumosStockBajo);
router.get("/insumos",            getInsumos);
router.get("/insumos/:id/movimientos", requireAdmin, getMovimientosInsumo);
router.get("/inventario",         getInventario);

router.get("/inventario/for-user", requireSoporteOAdmin, getInsumosForUser);

router.get("/pendientes",         requireAdmin, getSolicitudesPendientes);
router.get("/empleado/:id_empleado", requireOwnerOrAdmin(), getSolicitudesByEmpleado);
router.post("/", solicitudLimiter, validate(schemaCrearSolicitud), crearSolicitud);
// El propio solicitante cancela su solicitud abierta (el controlador verifica que sea suya).
router.patch("/:id/cancelar", cancelarSolicitud);
router.get("/folio/:folio", getSolicitudByFolio);
router.get("/:id", getSolicitudById);

export default router;

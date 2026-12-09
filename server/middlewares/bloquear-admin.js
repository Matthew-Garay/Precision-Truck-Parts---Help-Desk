/**
 * bloquear-admin.js
 *
 * Impide que un administrador (id_rol 1) cree tickets o solicitudes de insumo.
 * Esas acciones son del personal de Soporte; el administrador gestiona, asigna
 * y entrega. Los registros que ya existan no se modifican.
 *
 * Sin dependencias de base de datos, para poder probarlo en aislamiento.
 *
 * @module server/middlewares/bloquear-admin
 * @exports bloquearAdmin
 */
export function bloquearAdmin(req, res, next) {
  if (req.usuario?.id_rol === 1) {
    return res.status(403).json({
      error: "Los administradores no crean tickets ni solicitudes de insumo: asígnalos o gestiónalos desde el panel.",
    });
  }
  next();
}

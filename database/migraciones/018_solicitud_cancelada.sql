-- 018_solicitud_cancelada.sql
-- El solicitante puede cancelar su solicitud de insumos mientras sigue
-- "En proceso" (antes tenía que pedírselo a un administrador). La solicitud
-- cancelada queda cerrada, con fecha de atención, y no descuenta stock.
--
-- Aplicar UNA vez:  npm run migrar -- database/migraciones/018_solicitud_cancelada.sql

ALTER TABLE solicitud
  MODIFY estatus enum('En proceso','Aceptado','Rechazado','Cancelado') NOT NULL DEFAULT 'En proceso';

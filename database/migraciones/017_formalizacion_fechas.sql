-- 017_formalizacion_fechas.sql
-- Formalización del esquema (auditoría de base de datos):
--   1. Fechas de alta obligatorias. Siempre tuvieron valor por defecto, pero la
--      columna aceptaba NULL; un NULL rompía el cálculo del SLA (ticket) y los
--      reportes de accesos. Las filas antiguas sin fecha se rellenan con la
--      fecha más cercana que respeta los CHECK existentes (alta <= cierre).
--   2. Índice por fecha de entrada en historial_acceso: los accesos del día y
--      la limpieza de sesiones filtran por fecha sin empleado.
--
-- Aplicar UNA vez:  npm run migrar -- database/migraciones/017_formalizacion_fechas.sql

UPDATE ticket
   SET fecha_subido = COALESCE(fecha_resuelto, NOW())
 WHERE fecha_subido IS NULL;

ALTER TABLE ticket
  MODIFY fecha_subido datetime NOT NULL DEFAULT CURRENT_TIMESTAMP;

UPDATE historial_acceso
   SET fecha_entrada = COALESCE(fecha_salida, NOW())
 WHERE fecha_entrada IS NULL;

ALTER TABLE historial_acceso
  MODIFY fecha_entrada datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD KEY idx_acceso_fecha (fecha_entrada);

UPDATE manual SET fecha_subida = COALESCE(fecha_cambio, NOW()) WHERE fecha_subida IS NULL;
UPDATE manual SET fecha_cambio = fecha_subida WHERE fecha_cambio IS NULL;

ALTER TABLE manual
  MODIFY fecha_subida datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  MODIFY fecha_cambio datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP;

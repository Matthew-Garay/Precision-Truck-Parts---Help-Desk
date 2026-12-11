-- 021_cierre_y_reapertura_tickets.sql
-- Cierre definitivo de tickets resueltos. El estatus "Resuelto" no cambia (las
-- métricas siguen igual); el cierre se marca con fecha_cierre:
--   · cuando el empleado califica la atención, o
--   · 4 días después de la resolución, si no responde (cierre automático).
-- aviso_cierre guarda cuándo se avisó al empleado que el ticket se cerrará
-- (un día antes), para no avisar dos veces.
-- Un ticket cerrado (o resuelto) se puede reabrir: vuelve a "En proceso" y
-- conserva comentarios e historial.
--
-- Aplicar UNA vez:  npm run migrar -- database/migraciones/021_cierre_y_reapertura_tickets.sql
-- Solo agrega columnas nulas: no modifica datos existentes.

ALTER TABLE ticket
  ADD COLUMN fecha_cierre DATETIME NULL DEFAULT NULL
    COMMENT 'Cierre definitivo: calificación del empleado o cierre automático a los 4 días' AFTER fecha_resuelto,
  ADD COLUMN aviso_cierre DATETIME NULL DEFAULT NULL
    COMMENT 'Cuándo se avisó al empleado que el ticket se cerrará' AFTER fecha_cierre;

-- Los tickets ya calificados se consideran cerrados desde su resolución.
UPDATE ticket SET fecha_cierre = fecha_resuelto
 WHERE estatus = 'Resuelto' AND calificacion IS NOT NULL AND fecha_cierre IS NULL;

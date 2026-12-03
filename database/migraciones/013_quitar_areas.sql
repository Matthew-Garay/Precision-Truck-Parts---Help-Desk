-- 013_quitar_areas.sql — Se quitan las áreas del sistema. Los reportes ahora agrupan por puesto
-- (tabla departamento), que es el nivel que ya existía.
-- Destructiva: elimina la tabla `area` y la columna departamento.id_area.
-- Antes de aplicar: respaldo en Backups/respaldo_areas_* (mysqldump de precision_helpdesk).
--
-- Aplicar UNA vez:  npm run migrar -- database/migraciones/013_quitar_areas.sql

ALTER TABLE departamento DROP FOREIGN KEY fk_departamento_area;
ALTER TABLE departamento DROP INDEX idx_departamento_area;
ALTER TABLE departamento DROP COLUMN id_area;
DROP TABLE area;

-- 020_quitar_tablas_antiguas.sql
-- Quita lo que 019 reemplazó: articulo_conocimiento y manual (ya viven en documento),
-- y la columna temporal origen_id de documento.
--
-- Aplicar DESPUÉS de 019 y de comprobar que la aplicación funciona:
--   npm run migrar -- database/migraciones/020_quitar_tablas_antiguas.sql
-- Antes: npm run respaldar   (la copia guarda también las tablas antiguas)

ALTER TABLE documento DROP COLUMN origen_id;
DROP TABLE articulo_conocimiento;
DROP TABLE manual;

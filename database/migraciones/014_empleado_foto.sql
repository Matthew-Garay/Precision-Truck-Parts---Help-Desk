-- 014_empleado_foto.sql
-- Foto de perfil del empleado, tomada de Zoho al iniciar sesión con Zoho.
-- La imagen vive en storage/Perfiles/<id_empleado>.jpg (ruta privada, servida
-- solo por GET /api/empleados/:id/foto). Esta columna guarda cuándo se
-- sincronizó por última vez; NULL = sin foto.
--
-- Aplicar UNA vez:  mysql -u root -p precision_helpdesk < database/migraciones/014_empleado_foto.sql

ALTER TABLE `empleado`
  ADD COLUMN `foto_actualizada` datetime DEFAULT NULL;

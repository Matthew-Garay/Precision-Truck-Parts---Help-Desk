-- 016_acceso_ip.sql
-- IP desde la que se inició cada sesión (IPv4 o IPv6). La llena el login normal
-- y el de Zoho; el Monitor del servidor la muestra en accesos e intentos.
--
-- Aplicar UNA vez:  npm run migrar -- database/migraciones/016_acceso_ip.sql

ALTER TABLE `historial_acceso`
  ADD COLUMN `ip` varchar(45) DEFAULT NULL AFTER `fecha_salida`;

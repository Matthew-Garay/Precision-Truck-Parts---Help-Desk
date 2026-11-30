-- 010_evidencia_tipo.sql — Fotos de la solución del técnico en los tickets.
-- Las evidencias pasan a distinguir "incidencia" (foto del reporte, lo de siempre)
-- y "solucion" (foto que sube el técnico al resolver). Las existentes quedan como incidencia.
-- Aplicar con: node --import ./server/load-env.js server/scripts/aplicar-migracion.js database/migraciones/010_evidencia_tipo.sql

ALTER TABLE `ticket_evidencia`
  ADD COLUMN `tipo` ENUM('incidencia','solucion') NOT NULL DEFAULT 'incidencia'
    COMMENT 'Foto del reporte o foto de la solución del técnico' AFTER `tipo_mime`,
  ADD KEY `idx_evidencia_tipo` (`id_ticket`, `tipo`);

-- 011_movimiento_uso.sql — Separa el consumo interno de Soporte Técnico de las entregas a usuarios.
-- Los movimientos existentes quedan como 'entrega' (su comportamiento no cambia).
-- Aplicar ANTES de desplegar el código que lee la columna "uso".
ALTER TABLE `movimiento_inventario`
  ADD COLUMN `uso` ENUM('entrega','soporte_interno') NOT NULL DEFAULT 'entrega'
    COMMENT 'entrega a usuario o consumo interno de Soporte Técnico' AFTER `tipo`,
  ADD KEY `idx_mi_uso_fecha` (`uso`, `fecha`);

-- 012_direccion_empleado.sql — Dirección de cada colaborador (Dirección Comercial, de TI, etc.).
-- Aditiva: no modifica ni borra datos existentes.
CREATE TABLE IF NOT EXISTS `direccion` (
  `id_direccion` int NOT NULL AUTO_INCREMENT,
  `nombre_direccion` varchar(100) NOT NULL,
  PRIMARY KEY (`id_direccion`),
  UNIQUE KEY `uq_direccion_nombre` (`nombre_direccion`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
-- La columna se agrega con server/scripts de aplicación (verifica que no exista).
-- ALTER TABLE `empleado` ADD COLUMN `id_direccion` int NULL, ADD CONSTRAINT `fk_empleado_direccion` FOREIGN KEY (`id_direccion`) REFERENCES `direccion` (`id_direccion`);

-- =============================================================================
--  ESQUEMA (solo estructura, sin datos)
--  Precision HelpDesk — regenerado 2026-12-09 con server/scripts/regenerar-schema.js
--  desde la base con las migraciones hasta la 020 aplicadas.
--  No editar a mano: los cambios van en database/migraciones/NNN_*.sql.
-- =============================================================================

CREATE DATABASE IF NOT EXISTS `precision_helpdesk` DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE `precision_helpdesk`;

/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;
/*!40101 SET @OLD_CHARACTER_SET_RESULTS=@@CHARACTER_SET_RESULTS */;
/*!40101 SET @OLD_COLLATION_CONNECTION=@@COLLATION_CONNECTION */;
/*!50503 SET NAMES utf8mb4 */;
/*!40014 SET @OLD_UNIQUE_CHECKS=@@UNIQUE_CHECKS, UNIQUE_CHECKS=0 */;
/*!40014 SET @OLD_FOREIGN_KEY_CHECKS=@@FOREIGN_KEY_CHECKS, FOREIGN_KEY_CHECKS=0 */;

DROP TABLE IF EXISTS `bitacora`;
CREATE TABLE `bitacora` (
  `id_bitacora` int NOT NULL AUTO_INCREMENT,
  `entidad` enum('ticket','salida_interna','empleado') COLLATE utf8mb4_unicode_ci NOT NULL COMMENT 'Tabla a la que se refiere id_registro',
  `id_registro` int NOT NULL COMMENT 'PK del registro afectado (sin FK: es polimórfico)',
  `campo` varchar(60) COLLATE utf8mb4_unicode_ci NOT NULL,
  `valor_anterior` text COLLATE utf8mb4_unicode_ci,
  `valor_nuevo` text COLLATE utf8mb4_unicode_ci,
  `motivo` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `id_empleado` int NOT NULL COMMENT 'Quién hizo el cambio',
  `fecha` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id_bitacora`),
  KEY `idx_bit_registro` (`entidad`,`id_registro`,`fecha`),
  KEY `idx_bit_fecha` (`fecha`),
  KEY `fk_bit_empleado` (`id_empleado`),
  CONSTRAINT `fk_bit_empleado` FOREIGN KEY (`id_empleado`) REFERENCES `empleado` (`id_empleado`) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `categoria`;
CREATE TABLE `categoria` (
  `id_categoria` int NOT NULL AUTO_INCREMENT,
  `nombre_categoria` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `en_ticket` tinyint(1) NOT NULL DEFAULT '0' COMMENT 'Disponible en tickets',
  `en_insumo` tinyint(1) NOT NULL DEFAULT '0' COMMENT 'Disponible en insumos',
  `en_manual` tinyint(1) NOT NULL DEFAULT '0' COMMENT 'Disponible en manuales / base de conocimiento',
  PRIMARY KEY (`id_categoria`),
  UNIQUE KEY `uq_nombre_categoria` (`nombre_categoria`),
  CONSTRAINT `chk_cat_ambitos` CHECK (((`en_ticket` in (0,1)) and (`en_insumo` in (0,1)) and (`en_manual` in (0,1))))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `direccion`;
CREATE TABLE `direccion` (
  `id_direccion` int NOT NULL AUTO_INCREMENT,
  `nombre_direccion` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  PRIMARY KEY (`id_direccion`),
  UNIQUE KEY `uq_direccion_nombre` (`nombre_direccion`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `documento`;
CREATE TABLE `documento` (
  `id_documento` int NOT NULL AUTO_INCREMENT,
  `tipo` enum('articulo','manual') COLLATE utf8mb4_unicode_ci NOT NULL,
  `titulo` varchar(200) COLLATE utf8mb4_unicode_ci NOT NULL,
  `resumen` text COLLATE utf8mb4_unicode_ci,
  `contenido` mediumtext COLLATE utf8mb4_unicode_ci COMMENT 'Artículo: Markdown. Manual: texto del PDF para búsqueda (NULL = pendiente)',
  `etiquetas` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT 'Solo artículos: palabras clave separadas por coma',
  `ruta_pdf` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT 'Solo manuales',
  `id_categoria` int NOT NULL,
  `publicado` tinyint(1) NOT NULL DEFAULT '1' COMMENT '0 = borrador',
  `vistas` int unsigned NOT NULL DEFAULT '0',
  `creado_por` int DEFAULT NULL,
  `editado_por` int DEFAULT NULL,
  `fecha_creacion` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `fecha_cambio` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id_documento`),
  KEY `idx_documento_tipo` (`tipo`,`publicado`,`fecha_cambio`),
  KEY `idx_documento_categoria` (`id_categoria`),
  KEY `fk_documento_creado` (`creado_por`),
  KEY `fk_documento_editado` (`editado_por`),
  CONSTRAINT `fk_documento_categoria` FOREIGN KEY (`id_categoria`) REFERENCES `categoria` (`id_categoria`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_documento_creado` FOREIGN KEY (`creado_por`) REFERENCES `empleado` (`id_empleado`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `fk_documento_editado` FOREIGN KEY (`editado_por`) REFERENCES `empleado` (`id_empleado`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `chk_documento_manual` CHECK (((`tipo` <> _utf8mb4'manual') or (`ruta_pdf` is not null))),
  CONSTRAINT `chk_documento_publicado` CHECK ((`publicado` in (0,1)))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `documento_voto`;
CREATE TABLE `documento_voto` (
  `id_documento` int NOT NULL,
  `id_empleado` int NOT NULL,
  `util` tinyint(1) NOT NULL COMMENT '1 = me sirvió, 0 = no',
  `fecha` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id_documento`,`id_empleado`),
  KEY `fk_voto_empleado` (`id_empleado`),
  CONSTRAINT `fk_voto_documento` FOREIGN KEY (`id_documento`) REFERENCES `documento` (`id_documento`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_voto_empleado` FOREIGN KEY (`id_empleado`) REFERENCES `empleado` (`id_empleado`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `chk_voto_util` CHECK ((`util` in (0,1)))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `empleado`;
CREATE TABLE `empleado` (
  `id_empleado` int NOT NULL AUTO_INCREMENT,
  `num_empleado` varchar(20) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `nombre` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
  `ap_paterno` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
  `ap_materno` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `email` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `password` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `rol` enum('Administrador','Usuario') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'Usuario',
  `estatus` enum('Activo','Inactivo') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'Activo',
  `id_puesto` int NOT NULL,
  `id_direccion` int DEFAULT NULL,
  `id_sucursal` int DEFAULT NULL,
  `token_version` int NOT NULL DEFAULT '0',
  `foto_actualizada` datetime DEFAULT NULL,
  `fecha_eliminacion` datetime DEFAULT NULL COMMENT 'NULL = no eliminado (baja lógica); quién lo eliminó: ver bitacora',
  PRIMARY KEY (`id_empleado`),
  UNIQUE KEY `uq_email` (`email`),
  UNIQUE KEY `uq_num_empleado` (`num_empleado`),
  KEY `idx_empleado_baja` (`fecha_eliminacion`),
  KEY `fk_empleado_puesto` (`id_puesto`),
  KEY `fk_empleado_direccion` (`id_direccion`),
  KEY `fk_empleado_sucursal` (`id_sucursal`),
  CONSTRAINT `fk_empleado_direccion` FOREIGN KEY (`id_direccion`) REFERENCES `direccion` (`id_direccion`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_empleado_puesto` FOREIGN KEY (`id_puesto`) REFERENCES `puesto` (`id_puesto`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_empleado_sucursal` FOREIGN KEY (`id_sucursal`) REFERENCES `sucursal` (`id_sucursal`) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `historial_acceso`;
CREATE TABLE `historial_acceso` (
  `id_acceso` int NOT NULL AUTO_INCREMENT,
  `id_empleado` int NOT NULL,
  `fecha_entrada` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `fecha_salida` datetime DEFAULT NULL,
  PRIMARY KEY (`id_acceso`),
  KEY `idx_acceso_empleado_fecha` (`id_empleado`,`fecha_entrada`),
  CONSTRAINT `fk_historial_empleado` FOREIGN KEY (`id_empleado`) REFERENCES `empleado` (`id_empleado`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `chk_acceso_fechas` CHECK (((`fecha_salida` is null) or (`fecha_salida` >= `fecha_entrada`)))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `insumo`;
CREATE TABLE `insumo` (
  `id_insumo` int NOT NULL AUTO_INCREMENT,
  `num_serie` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT 'Código/serie de referencia. No es único (varios insumos comparten código)',
  `nombre` varchar(150) COLLATE utf8mb4_unicode_ci NOT NULL,
  `descripcion` text COLLATE utf8mb4_unicode_ci,
  `marca` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `modelo` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `stock` int NOT NULL DEFAULT '0',
  `estado` enum('Excelente','Bueno','Regular','Malo','Dañado') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'Bueno',
  `id_categoria` int NOT NULL,
  `imagen_url` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `activo` tinyint(1) NOT NULL DEFAULT '1',
  `visible_publico` tinyint(1) NOT NULL DEFAULT '1' COMMENT '1 = visible al público',
  PRIMARY KEY (`id_insumo`),
  KEY `fk_insumo_categoria` (`id_categoria`),
  KEY `idx_insumo_catalogo` (`activo`,`visible_publico`,`stock`),
  KEY `idx_insumo_num_serie` (`num_serie`),
  CONSTRAINT `fk_insumo_categoria` FOREIGN KEY (`id_categoria`) REFERENCES `categoria` (`id_categoria`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `chk_stock` CHECK ((`stock` >= 0))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `movimiento_inventario`;
CREATE TABLE `movimiento_inventario` (
  `id_movimiento` int NOT NULL AUTO_INCREMENT,
  `id_insumo` int NOT NULL,
  `tipo` enum('Entrada','Salida','Ajuste') COLLATE utf8mb4_unicode_ci NOT NULL,
  `cantidad` int NOT NULL,
  `stock_anterior` int NOT NULL DEFAULT '0',
  `stock_nuevo` int NOT NULL DEFAULT '0',
  `id_solicitud` int DEFAULT NULL COMMENT 'Documento origen: solicitud (excluyente con id_salida)',
  `id_salida` int DEFAULT NULL COMMENT 'Documento origen: salida interna (excluyente con id_solicitud)',
  `id_empleado` int DEFAULT NULL,
  `motivo` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `fecha` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT 'Fecha del movimiento',
  `fecha_registro` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT 'Cuándo se capturó',
  PRIMARY KEY (`id_movimiento`),
  KEY `idx_mi_insumo_fecha` (`id_insumo`,`fecha`),
  KEY `idx_mi_tipo_fecha` (`tipo`,`fecha`),
  KEY `idx_mi_solicitud` (`id_solicitud`),
  KEY `idx_mi_salida` (`id_salida`),
  KEY `fk_mi_empleado` (`id_empleado`),
  CONSTRAINT `fk_mi_empleado` FOREIGN KEY (`id_empleado`) REFERENCES `empleado` (`id_empleado`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `fk_mi_insumo` FOREIGN KEY (`id_insumo`) REFERENCES `insumo` (`id_insumo`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_mi_salida` FOREIGN KEY (`id_salida`) REFERENCES `salida_interna` (`id_salida`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_mi_solicitud` FOREIGN KEY (`id_solicitud`) REFERENCES `solicitud` (`id_solicitud`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `chk_mi_aritmetica` CHECK ((((`tipo` = _utf8mb4'Entrada') and (`stock_nuevo` = (`stock_anterior` + `cantidad`))) or ((`tipo` = _utf8mb4'Salida') and (`stock_nuevo` = (`stock_anterior` - `cantidad`))) or (`tipo` = _utf8mb4'Ajuste'))),
  CONSTRAINT `chk_mi_cantidad` CHECK ((`cantidad` > 0)),
  CONSTRAINT `chk_mi_origen_doc` CHECK (((`id_solicitud` is null) or (`id_salida` is null)))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `puesto`;
CREATE TABLE `puesto` (
  `id_puesto` int NOT NULL AUTO_INCREMENT,
  `nombre_puesto` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  PRIMARY KEY (`id_puesto`),
  UNIQUE KEY `uq_nombre_puesto` (`nombre_puesto`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `salida_interna`;
CREATE TABLE `salida_interna` (
  `id_salida` int NOT NULL AUTO_INCREMENT,
  `folio_salida` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL COMMENT 'SAL-YYYYMM-NNNN',
  `fecha` datetime NOT NULL COMMENT 'Fecha y hora física de la salida',
  `prioridad` enum('Baja','Media','Alta','Urgente') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'Media',
  `estatus` enum('Activa','Anulada') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'Activa' COMMENT 'Motivo de anulación: ver bitacora',
  `id_sucursal_origen` int DEFAULT NULL,
  `id_sucursal_destino` int DEFAULT NULL COMMENT 'NULL = consumo sin sucursal destino',
  `id_solicitante` int NOT NULL COMMENT 'Quién se lleva el material',
  `justificacion` text COLLATE utf8mb4_unicode_ci,
  `id_registro` int DEFAULT NULL COMMENT 'Empleado que capturó',
  `fecha_registro` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id_salida`),
  UNIQUE KEY `uq_folio_salida` (`folio_salida`),
  KEY `idx_salida_fecha` (`fecha`),
  KEY `idx_salida_solicitante` (`id_solicitante`),
  KEY `idx_salida_destino_fecha` (`id_sucursal_destino`,`fecha`),
  KEY `fk_sal_suc_origen` (`id_sucursal_origen`),
  KEY `fk_sal_registro` (`id_registro`),
  CONSTRAINT `fk_sal_registro` FOREIGN KEY (`id_registro`) REFERENCES `empleado` (`id_empleado`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `fk_sal_solicitante` FOREIGN KEY (`id_solicitante`) REFERENCES `empleado` (`id_empleado`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_sal_suc_destino` FOREIGN KEY (`id_sucursal_destino`) REFERENCES `sucursal` (`id_sucursal`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_sal_suc_origen` FOREIGN KEY (`id_sucursal_origen`) REFERENCES `sucursal` (`id_sucursal`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `chk_sal_ruta` CHECK (((`id_sucursal_origen` is null) or (`id_sucursal_destino` is null) or (`id_sucursal_origen` <> `id_sucursal_destino`)))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='Cabecera de salidas internas';

DROP TABLE IF EXISTS `solicitud`;
CREATE TABLE `solicitud` (
  `id_solicitud` int NOT NULL AUTO_INCREMENT,
  `folio_solicitud` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
  `fecha` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `estatus` enum('En proceso','Aceptado','Rechazado') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'En proceso',
  `prioridad` enum('Baja','Media','Alta','Urgente') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'Media',
  `id_empleado` int NOT NULL,
  `id_sucursal_origen` int DEFAULT NULL,
  `id_sucursal_destino` int DEFAULT NULL,
  `fecha_atencion` datetime DEFAULT NULL,
  `observacion` text COLLATE utf8mb4_unicode_ci,
  `observacion_por` int DEFAULT NULL,
  `observacion_fecha` datetime DEFAULT NULL,
  PRIMARY KEY (`id_solicitud`),
  UNIQUE KEY `uq_folio` (`folio_solicitud`),
  KEY `idx_solicitud_estatus_fecha` (`estatus`,`fecha`),
  KEY `idx_solicitud_empleado_fecha` (`id_empleado`,`fecha`),
  KEY `idx_solicitud_ruta` (`id_sucursal_origen`,`id_sucursal_destino`),
  KEY `fk_solicitud_sucursal_destino` (`id_sucursal_destino`),
  KEY `fk_solicitud_observacion_por` (`observacion_por`),
  CONSTRAINT `fk_sol_empleado` FOREIGN KEY (`id_empleado`) REFERENCES `empleado` (`id_empleado`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_solicitud_observacion_por` FOREIGN KEY (`observacion_por`) REFERENCES `empleado` (`id_empleado`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `fk_solicitud_sucursal_destino` FOREIGN KEY (`id_sucursal_destino`) REFERENCES `sucursal` (`id_sucursal`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_solicitud_sucursal_origen` FOREIGN KEY (`id_sucursal_origen`) REFERENCES `sucursal` (`id_sucursal`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `chk_sol_atencion` CHECK (((`estatus` = _utf8mb4'En proceso') = (`fecha_atencion` is null))),
  CONSTRAINT `chk_sol_ruta` CHECK (((`id_sucursal_origen` is null) or (`id_sucursal_destino` is null) or (`id_sucursal_origen` <> `id_sucursal_destino`)))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `solicitud_insumo`;
CREATE TABLE `solicitud_insumo` (
  `id_solicitud_insumo` int NOT NULL AUTO_INCREMENT,
  `id_solicitud` int NOT NULL,
  `id_insumo` int NOT NULL,
  `descripcion` text COLLATE utf8mb4_unicode_ci,
  `cantidad` int NOT NULL DEFAULT '1',
  `cantidad_aprobada` int DEFAULT NULL,
  `aprobado` tinyint(1) GENERATED ALWAYS AS ((case when (`cantidad_aprobada` is null) then NULL when (`cantidad_aprobada` > 0) then 1 else 0 end)) VIRTUAL COMMENT 'NULL sin decidir, 1 aceptado, 0 negado',
  PRIMARY KEY (`id_solicitud_insumo`),
  UNIQUE KEY `uq_si_solicitud_insumo` (`id_solicitud`,`id_insumo`),
  KEY `fk_si_insumo` (`id_insumo`),
  CONSTRAINT `fk_si_insumo` FOREIGN KEY (`id_insumo`) REFERENCES `insumo` (`id_insumo`) ON DELETE RESTRICT,
  CONSTRAINT `fk_si_solicitud` FOREIGN KEY (`id_solicitud`) REFERENCES `solicitud` (`id_solicitud`) ON DELETE CASCADE,
  CONSTRAINT `chk_si_aprobada` CHECK (((`cantidad_aprobada` is null) or ((`cantidad_aprobada` >= 0) and (`cantidad_aprobada` <= `cantidad`)))),
  CONSTRAINT `chk_si_cantidad` CHECK ((`cantidad` > 0))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `sucursal`;
CREATE TABLE `sucursal` (
  `id_sucursal` int NOT NULL AUTO_INCREMENT,
  `nombre_sucursal` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  PRIMARY KEY (`id_sucursal`),
  UNIQUE KEY `uq_nombre_sucursal` (`nombre_sucursal`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `ticket`;
CREATE TABLE `ticket` (
  `id_ticket` int NOT NULL AUTO_INCREMENT,
  `folio_ticket` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
  `titulo` varchar(150) COLLATE utf8mb4_unicode_ci NOT NULL,
  `descripcion` text COLLATE utf8mb4_unicode_ci NOT NULL,
  `fecha_subido` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `fecha_resuelto` datetime DEFAULT NULL,
  `fecha_cierre` datetime DEFAULT NULL COMMENT 'Cierre definitivo: calificación del empleado o cierre automático a los 4 días',
  `aviso_cierre` datetime DEFAULT NULL COMMENT 'Cuándo se avisó al empleado que el ticket se cerrará',
  `estatus` enum('En proceso','Resuelto','No Resuelto','Cancelado') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'En proceso',
  `prioridad` enum('Baja','Media','Alta','Urgente') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'Media',
  `comentarios` text COLLATE utf8mb4_unicode_ci,
  `id_empleado` int NOT NULL,
  `id_categoria` int NOT NULL,
  `id_tecnico` int DEFAULT NULL,
  `calificacion` tinyint DEFAULT NULL,
  PRIMARY KEY (`id_ticket`),
  UNIQUE KEY `uq_folio_ticket` (`folio_ticket`),
  KEY `idx_ticket_estatus_fecha` (`estatus`,`fecha_subido`),
  KEY `idx_ticket_empleado_estatus` (`id_empleado`,`estatus`),
  KEY `idx_ticket_tecnico_estatus` (`id_tecnico`,`estatus`),
  KEY `idx_ticket_categoria_fecha` (`id_categoria`,`fecha_subido`),
  KEY `idx_ticket_resuelto` (`fecha_resuelto`),
  CONSTRAINT `fk_ticket_categoria` FOREIGN KEY (`id_categoria`) REFERENCES `categoria` (`id_categoria`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_ticket_empleado` FOREIGN KEY (`id_empleado`) REFERENCES `empleado` (`id_empleado`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_ticket_tecnico` FOREIGN KEY (`id_tecnico`) REFERENCES `empleado` (`id_empleado`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `chk_ticket_calif` CHECK (((`calificacion` is null) or (`calificacion` between 1 and 5))),
  CONSTRAINT `chk_ticket_calif_estatus` CHECK (((`calificacion` is null) or (`estatus` = _utf8mb4'Resuelto'))),
  CONSTRAINT `chk_ticket_cierre` CHECK (((`fecha_resuelto` is null) or (`fecha_resuelto` >= `fecha_subido`)))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `ticket_evidencia`;
CREATE TABLE `ticket_evidencia` (
  `id_evidencia` int NOT NULL AUTO_INCREMENT,
  `id_ticket` int NOT NULL,
  `nombre_archivo` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL COMMENT 'Dentro de storage/Evidencias_Tickets/<folio>/',
  `tipo_mime` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `tipo` enum('incidencia','solucion') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'incidencia',
  `tamano_bytes` int unsigned DEFAULT NULL,
  `id_subio` int DEFAULT NULL,
  `fecha_subida` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id_evidencia`),
  UNIQUE KEY `uq_evidencia_archivo` (`id_ticket`,`nombre_archivo`),
  KEY `idx_evidencia_tipo` (`id_ticket`,`tipo`),
  KEY `idx_evidencia_subio` (`id_subio`),
  CONSTRAINT `fk_ev_subio` FOREIGN KEY (`id_subio`) REFERENCES `empleado` (`id_empleado`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `fk_ev_ticket` FOREIGN KEY (`id_ticket`) REFERENCES `ticket` (`id_ticket`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP VIEW IF EXISTS `v_movimiento_inventario`;
CREATE VIEW `v_movimiento_inventario` AS select `m`.`id_movimiento` AS `id_movimiento`,`m`.`id_insumo` AS `id_insumo`,`m`.`tipo` AS `tipo`,`m`.`cantidad` AS `cantidad`,`m`.`stock_anterior` AS `stock_anterior`,`m`.`stock_nuevo` AS `stock_nuevo`,`m`.`id_solicitud` AS `id_solicitud`,`m`.`id_salida` AS `id_salida`,`m`.`id_empleado` AS `id_empleado`,`m`.`motivo` AS `motivo`,`m`.`fecha` AS `fecha`,`m`.`fecha_registro` AS `fecha_registro`,coalesce(`s`.`id_sucursal_origen`,`so`.`id_sucursal_origen`) AS `id_sucursal_origen`,coalesce(`s`.`id_sucursal_destino`,`so`.`id_sucursal_destino`) AS `id_sucursal_destino` from ((`movimiento_inventario` `m` left join `salida_interna` `s` on((`s`.`id_salida` = `m`.`id_salida`))) left join `solicitud` `so` on((`so`.`id_solicitud` = `m`.`id_solicitud`)));

/*!40014 SET FOREIGN_KEY_CHECKS=@OLD_FOREIGN_KEY_CHECKS */;
/*!40014 SET UNIQUE_CHECKS=@OLD_UNIQUE_CHECKS */;
/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;

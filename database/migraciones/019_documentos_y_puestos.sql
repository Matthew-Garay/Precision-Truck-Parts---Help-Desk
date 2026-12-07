-- 019_documentos_y_puestos.sql
-- Dos cambios de estructura, sin perder datos:
--   1) articulo_conocimiento + manual  ->  documento (tipo = 'articulo' | 'manual').
--      articulo_voto pasa a documento_voto (apunta a documento).
--   2) departamento  ->  puesto (la tabla guardaba puestos de trabajo, no áreas).
--
-- Las tablas antiguas NO se borran aquí: quedan como referencia hasta comprobar
-- que la aplicación funciona. Se quitan con 020_quitar_tablas_antiguas.sql.
--
-- Aplicar UNA vez:  npm run migrar -- database/migraciones/019_documentos_y_puestos.sql
-- Antes: npm run respaldar

-- ── 1) Documentos ─────────────────────────────────────────────────────────
CREATE TABLE documento (
  id_documento   INT NOT NULL AUTO_INCREMENT,
  tipo           ENUM('articulo','manual') NOT NULL,
  titulo         VARCHAR(200) NOT NULL,
  resumen        TEXT NULL,
  contenido      MEDIUMTEXT NULL COMMENT 'Artículo: Markdown. Manual: texto del PDF para búsqueda (NULL = pendiente)',
  etiquetas      VARCHAR(255) NULL COMMENT 'Solo artículos: palabras clave separadas por coma',
  ruta_pdf       VARCHAR(255) NULL COMMENT 'Solo manuales',
  id_categoria   INT NOT NULL,
  publicado      TINYINT(1) NOT NULL DEFAULT 1 COMMENT '0 = borrador',
  vistas         INT UNSIGNED NOT NULL DEFAULT 0,
  creado_por     INT NULL,
  editado_por    INT NULL,
  fecha_creacion DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  fecha_cambio   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  origen_id      INT NULL COMMENT 'Temporal: id en la tabla antigua, solo para esta migración',
  PRIMARY KEY (id_documento),
  KEY idx_documento_tipo (tipo, publicado, fecha_cambio),
  KEY idx_documento_categoria (id_categoria),
  KEY fk_documento_creado (creado_por),
  KEY fk_documento_editado (editado_por),
  CONSTRAINT fk_documento_categoria FOREIGN KEY (id_categoria) REFERENCES categoria (id_categoria) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_documento_creado FOREIGN KEY (creado_por) REFERENCES empleado (id_empleado) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT fk_documento_editado FOREIGN KEY (editado_por) REFERENCES empleado (id_empleado) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT chk_documento_publicado CHECK (publicado IN (0,1)),
  CONSTRAINT chk_documento_manual CHECK (tipo <> 'manual' OR ruta_pdf IS NOT NULL)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO documento (tipo, titulo, resumen, contenido, ruta_pdf, id_categoria, publicado, vistas, fecha_creacion, fecha_cambio, origen_id)
SELECT 'manual', nombre, descripcion, contenido_texto, ruta_pdf, id_categoria, 1, 0, fecha_subida, fecha_cambio, id_manual
  FROM manual;

INSERT INTO documento (tipo, titulo, resumen, contenido, etiquetas, id_categoria, publicado, vistas, creado_por, editado_por, fecha_creacion, fecha_cambio, origen_id)
SELECT 'articulo', titulo, resumen, contenido, etiquetas, id_categoria, publicado, vistas, creado_por, editado_por, fecha_creacion, fecha_cambio, id_articulo
  FROM articulo_conocimiento;

-- Votos: de id_articulo a id_documento.
ALTER TABLE articulo_voto DROP FOREIGN KEY fk_voto_articulo;
ALTER TABLE articulo_voto DROP PRIMARY KEY;
ALTER TABLE articulo_voto ADD COLUMN id_documento INT NULL AFTER id_articulo;
UPDATE articulo_voto v
  JOIN documento d ON d.tipo = 'articulo' AND d.origen_id = v.id_articulo
   SET v.id_documento = d.id_documento;
ALTER TABLE articulo_voto DROP COLUMN id_articulo;
ALTER TABLE articulo_voto MODIFY id_documento INT NOT NULL;
ALTER TABLE articulo_voto ADD PRIMARY KEY (id_documento, id_empleado);
ALTER TABLE articulo_voto ADD CONSTRAINT fk_voto_documento FOREIGN KEY (id_documento) REFERENCES documento (id_documento) ON DELETE CASCADE ON UPDATE CASCADE;
RENAME TABLE articulo_voto TO documento_voto;

-- ── 2) Puestos ────────────────────────────────────────────────────────────
RENAME TABLE departamento TO puesto;
ALTER TABLE puesto RENAME COLUMN id_departamento TO id_puesto;
ALTER TABLE puesto RENAME COLUMN nombre_departamento TO nombre_puesto;
ALTER TABLE puesto RENAME INDEX uq_nombre_departamento TO uq_nombre_puesto;

ALTER TABLE empleado DROP FOREIGN KEY fk_empleado_depto;
ALTER TABLE empleado RENAME INDEX fk_empleado_depto TO fk_empleado_puesto;
ALTER TABLE empleado RENAME COLUMN id_departamento TO id_puesto;
ALTER TABLE empleado ADD CONSTRAINT fk_empleado_puesto FOREIGN KEY (id_puesto) REFERENCES puesto (id_puesto) ON DELETE RESTRICT ON UPDATE CASCADE;

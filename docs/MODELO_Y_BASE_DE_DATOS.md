# Modelo y estructura de datos

**Sistema:** PTP by Refividrio, HelpDesk y Gestión de Inventario TI.
**Titularidad:** software propietario de Precision Truck Parts, Parts and Accessories, S.A. de C.V. (PTP by Refividrio). Uso institucional y de documentación académica o de ingeniería.
**Alcance del documento:** modelo relacional, estandarización, normalización, reglas de integridad, evolución del esquema, diccionario de datos y hallazgos de auditoría. No describe procedimientos de instalación, respaldo, restauración ni despliegue, y omite cualquier dato real, credencial o valor sensible.

---

## 1. Contexto del motor relacional, estandarización y fuentes auditadas

### 1.1 Motor relacional

| Parámetro | Valor verificado |
|---|---|
| Motor relacional | MySQL 8.0. |
| Motor de almacenamiento | InnoDB en todas las tablas base: transaccional, con bloqueo de fila y recuperación ante fallos. |
| Juego de caracteres | utf8mb4. Admite acentos, eñes y el repertorio Unicode completo. |
| Cotejamiento | utf8mb4_unicode_ci en las 71 columnas de texto y de enumerado. Las comparaciones son insensibles a mayúsculas y acentos. |
| Criterio temporal | Todas las fechas son `DATETIME`; no hay columnas `TIMESTAMP`. La zona horaria se fija en la conexión que abre la aplicación, de modo que los valores no dependen de la configuración del servidor de base de datos. |
| Acceso | Única vía de acceso: el servidor de aplicación. Ningún cliente accede directamente a la base. |

### 1.2 Estandarización del esquema

La estandarización se verificó sobre los metadatos de la base en ejecución, sin leer datos personales.

| Dimensión | Medición | Lectura |
|---|---|---|
| Tablas base y vistas | 22 tablas base y 1 vista. | La vista es una proyección de lectura de las salidas internas; no almacena datos. |
| Columnas | 189 columnas en total. | Dos de ellas, de credenciales y control de sesión, se omiten del diccionario y del DBML por política. |
| Claves primarias | 22 de 22 tablas tienen clave primaria. 20 usan clave sustituta entera. 2 usan clave compuesta (votos de artículo y ámbitos de categoría). | La clave sustituta es la convención general. Las claves compuestas corresponden a relaciones de muchos a muchos. |
| Nulabilidad | 79 de 189 columnas admiten nulo. | Los nulos se reservan a atributos opcionales y a referencias de auditoría. Las columnas de identificación y de fechas obligatorias son `NOT NULL`. |
| Enteros | 79 columnas `int` con signo y 2 columnas `int unsigned`. | Inconsistencia menor: las columnas sin signo son el contador de vistas de artículos y el tamaño de las evidencias. Véase 7.1. |
| Fechas | 28 columnas `DATETIME`; ninguna `TIMESTAMP`. | Consistente. |
| Enumerados | 13 columnas `ENUM`, con 9 conjuntos de valores distintos. | Los conjuntos se reutilizan donde el significado es el mismo (por ejemplo, las cuatro columnas de prioridad). |
| Restricciones de dominio | 20 restricciones `CHECK`. | Véase la sección 3.3. |
| Unicidad | 13 restricciones `UNIQUE`. | Folios, correo, número de empleado, nombres de catálogo y unicidad compuesta de renglones, unidades y evidencias. |
| Claves foráneas | 46 claves foráneas. | Véase la sección 3.2. Todas tienen índice, ya sea propio o como prefijo de un índice compuesto. |

**Convenciones de nombre.** La clave primaria de cada tabla es `id_<entidad>`. Las referencias usan el nombre de la entidad referenciada. Las banderas son `tinyint(1)` y los catálogos usan `nombre_<entidad>`. Los folios de negocio tienen un prefijo por módulo.

**Heterogeneidad de auditoría.** Solo la tabla de insumos tiene columnas de creación y actualización (`created_at`, `updated_at`). Las demás tablas registran la auditoría mediante columnas de fecha y actor específicas por hecho (`fecha_subido`, `fecha_registro`, `creado_por`, entre otras). Es una decisión de diseño que favorece el registro del hecho de negocio, pero impide una auditoría uniforme. Véase 7.3.

### 1.3 Fuentes auditadas y vigencia

| Fuente | Descripción | Estado de la verificación |
|---|---|---|
| Base viva de la aplicación | 22 tablas base y 1 vista. Se consultaron metadatos: nombres, tipos, claves, restricciones, cotejamientos y reglas referenciales. Para el kárdex se consultaron agregados y secuencias de saldos, sin datos personales. | Verificada en la sesión de auditoría. |
| Esquema de referencia del repositorio | Script de definición con 22 tablas, 46 claves foráneas, 20 restricciones `CHECK`, 13 `UNIQUE` y la vista. | Coincide con la base viva en tablas, columnas, claves y restricciones. |
| Migraciones versionadas | 15 scripts, numerados del 001 al 015, que evolucionan el esquema en orden. | Revisadas en su contenido DDL (sección 3.5). No se volvieron a ejecutar en esta auditoría. |
| Código de acceso a datos | Servicios y controladores del servidor. | Revisión por patrones, no exhaustiva. Los valores de entrada se pasan como parámetros. La construcción dinámica de cláusulas usa fragmentos definidos en el código. Véase 7.1. |
| Esquema propuesto | Archivo de diseño destino, no aplicado a la base. | Comparado con el esquema de referencia. Véase 7.1. |
| Documento de normalización previo | Auditoría anterior de la base. | Retirado del repositorio. Varios hallazgos ya están resueltos por migraciones posteriores (sección 2.7). |

---

## 2. Análisis de normalización

### 2.1 Criterios formales

- **Primera forma normal (1FN).** Cada atributo contiene un solo valor atómico y no hay grupos repetitivos. Las relaciones de muchos a muchos se resuelven con tablas intermedias.
- **Segunda forma normal (2FN).** En una tabla con clave compuesta, cada atributo no clave depende de la clave completa, no de una parte de ella.
- **Tercera forma normal (3FN).** Ningún atributo no clave depende de otro atributo no clave.
- **Forma normal de Boyce-Codd (BCNF).** Todo determinante no trivial es una clave candidata.

Una **desviación controlada** es una denormalización intencional, documentada y protegida por restricciones. Una **desviación pendiente** es una anomalía sin control suficiente.

### 2.2 Primera forma normal (1FN)

La atomicidad se cumple en todas las tablas con dos excepciones documentadas. Las relaciones de muchos a muchos y de uno a muchos con detalle se resuelven así:

| Relación | Tabla que la resuelve | Observación |
|---|---|---|
| Categoría y módulos donde aplica | Ámbitos de categoría | Reemplazó banderas booleanas en la tabla de categorías (migración 006). |
| Solicitud e insumos | Renglones de solicitud | Una fila por insumo solicitado. |
| Ticket y evidencias | Evidencias de ticket | Entidad propia con archivo, tipo y actor. |
| Insumo y piezas individuales | Unidades de insumo | Una fila por pieza controlada por número de serie. |
| Artículo y empleados votantes | Votos de artículo | Una fila por voto. |
| Salida y correcciones | Cambios de salida | Una fila por corrección. |
| Salida y anulación | Anulaciones de salida | Entidad separada (migración 007). |

**Desviación pendiente: etiquetas de artículo.** El atributo `etiquetas` de los artículos de conocimiento es un texto libre de hasta 255 caracteres que puede contener varios términos. Se usa en la búsqueda por texto, y no se descompone en una tabla de etiquetas. Si la búsqueda por etiqueta exacta o el conteo por etiqueta llegaran a ser requisitos, el atributo debería normalizarse. Véase 7.3.

### 2.3 Segunda forma normal (2FN) y claves

**Claves candidatas.** Cada tabla tiene una clave primaria y, en su caso, claves candidatas declaradas como `UNIQUE`:

- Folios de ticket, solicitud y salida.
- Correo y número de empleado.
- Nombres de catálogo (categorías, departamentos, direcciones, roles y sucursales).
- Par solicitud e insumo en renglones.
- Par insumo y número de serie en unidades.
- Par ticket y nombre de archivo en evidencias.

**Índices de rendimiento.** Los índices compuestos, como estatus con fecha o empleado con estatus, no son claves. Existen para acelerar consultas frecuentes y no definen dependencias funcionales. Confundirlos con claves candidatas llevaría a una lectura errónea de la 2FN.

**Cumplimiento de 2FN.** Las tablas con clave compuesta son dos:

- **Votos de artículo.** La utilidad y la fecha dependen del artículo y del empleado en conjunto. Cumple 2FN.
- **Ámbitos de categoría.** No tiene atributos no clave. Cumple 2FN por construcción.

Los renglones de solicitud y las unidades usan clave sustituta más unicidad compuesta. La dependencia de sus atributos respecto de la clave candidata también se cumple.

### 2.4 Tercera forma normal (3FN) y BCNF

**Dependencias transitivas eliminadas.** Los atributos descriptivos de las entidades relacionadas no se repiten en la tabla que las referencia:

- El nombre del departamento, de la sucursal, del rol o de la dirección se obtiene de su catálogo.
- El nombre de la categoría de un ticket, insumo o manual se obtiene del catálogo de categorías.
- El nombre del insumo de un movimiento o de un renglón se obtiene de la tabla de insumos.

**Análisis de anomalías.**

| Tipo | Caso | Resultado |
|---|---|---|
| Inserción | Registrar un movimiento sin salida ni solicitud de origen. | Permitido: el movimiento puede ser una entrada o un ajuste sin documento. La restricción solo impide referenciar ambos documentos a la vez. |
| Inserción | Registrar un ticket para un empleado inexistente. | Impedido por clave foránea. |
| Actualización | Cambiar el nombre de una categoría. | Un solo cambio en el catálogo, sin duplicar datos. |
| Actualización | Corregir la cantidad de una entrada. | La corrección recalcula saldos posteriores en la misma transacción. La historia de salidas no se reescribe. |
| Borrado | Eliminar un empleado. | La baja es lógica. El borrado físico está restringido por claves foráneas en algunas tablas (véase 3.2). |
| Borrado | Eliminar un insumo con movimientos. | Impedido: el insumo solo se inhabilita. |

**Veredicto BCNF.** Los determinantes son claves candidatas, salvo en los atributos derivados que se documentan como desviaciones controladas en la sección 2.5. Ningún determinante no clave determina otro atributo no derivado. En la tabla de movimientos, los saldos anterior y nuevo dependen de la secuencia de operaciones y no de la clave del movimiento. Por eso cumplen BCNF solo si se aceptan como hechos registrados; la sección 2.5 documenta esa excepción.

### 2.5 Desviaciones controladas y justificadas

**Folios secuenciales por periodo.** El folio (por ejemplo, con prefijo de ticket, periodo y consecutivo) depende de un contador, no de los datos de la fila. Se genera dentro de la transacción que crea el registro, con bloqueo sobre el último consecutivo del periodo, y la restricción de unicidad del folio es la última barrera. La desviación es inevitable para un folio legible y está controlada por transacción y unicidad.

**Instantáneas inmutables del kárdex.** Las columnas de saldo anterior y saldo nuevo de cada movimiento son atributos derivados de la historia de inventario. Se conservan para que cada movimiento sea auditable sin recalcular toda la secuencia. Una restricción `CHECK` verifica la aritmética de entradas y salidas. La validez de la secuencia completa se analiza en la sección 3.4.

**Existencia del insumo como instantánea.** El stock de un insumo es un atributo derivado de sus movimientos. Se mantiene como instantánea por desempeño. Su integridad depende de dos reglas: la restricción de no negatividad y la escritura del movimiento en la misma transacción que actualiza el stock.

**Texto de respaldo cuando no hay registro en catálogo.** En las salidas internas, el solicitante, el responsable y el destino admiten un texto libre cuando la persona o el destino externo no existen como registro. La excepción responde al dominio real de las entregas y está protegida por restricciones de exclusividad: un participante puede tener referencia a catálogo o texto, como máximo uno.

**Aprobación derivada de renglones.** La columna de aprobación de los renglones de solicitud es una columna generada a partir de la cantidad aprobada. Evita que la bandera y la cantidad se contradigan.

### 2.6 Pendientes de normalización

**Evolución semántica de departamentos, áreas y puestos.** La estructura organizacional del modelo ha cambiado durante su evolución:

- La migración 008 creó una tabla de áreas y la relacionó con los departamentos, como un nivel superior de agrupación.
- La migración 013 eliminó esa tabla y la columna de relación. El modelo volvió a un solo nivel, el departamento.
- El modelo no contiene atributo de puesto. La organización no registra el puesto de cada empleado.

La reversión del nivel de áreas indica que la jerarquía organizacional no estaba definida. Antes de agregar otra jerarquía conviene decidir si el dominio la requiere y, en su caso, modelarla como catálogo propio con su historia. Véase 7.3.

**Comentarios del ticket.** El ticket conserva un campo de texto que guarda solo el valor vigente. La serie de comentarios con autor y fecha no tiene entidad propia. El historial de cambios conserva los valores anteriores de los campos, pero no la conversación. Se propone una tabla de comentarios.

**Atributos heredados del insumo.** El número de serie y el estado físico permanecen en la tabla de insumos, aunque el control individual ya existe en la tabla de unidades. Un insumo es un tipo de artículo con existencias; el número de serie pertenece a la pieza. Se propone retirar estos atributos cuando todos los insumos con control de serie usen la tabla de unidades.

**Etiquetas de artículo.** Véase 2.2.

### 2.7 Estado de la auditoría previa

| Hallazgo previo | Estado verificado |
|---|---|
| Banderas de ámbito de categoría como columnas. | **Resuelto.** Reemplazado por la tabla de ámbitos (migración 006). |
| Evidencias de ticket solo en disco. | **Resuelto.** Entidad propia de evidencias (migración 006). |
| Número de serie y estado en el insumo. | **Parcialmente resuelto.** El control por unidad existe; los atributos antiguos permanecen. |
| Datos del movimiento repetidos del documento origen. | **Resuelto en parte.** Las instantáneas de historia se conservan por diseño; las restricciones limitan las inconsistencias, pero no garantizan la secuencia (véase 3.4). |
| Columnas condicionales de salidas anuladas. | **Resuelto.** La anulación es una entidad separada (migración 007). |
| Texto de marcador en lugar de nulo. | **Pendiente.** Revisar atributos de texto con valores de marcador. |
| Reglas sin respaldo en la base. | **Resuelto** para cantidades positivas, rango de calificación, origen distinto de destino, aritmética de entradas y salidas, y unicidad de renglones. El ajuste del kárdex sigue sin verificación (véase 3.4). |
| Índices redundantes. | **Parcialmente resuelto.** La revisión actual identificó dos índices de clave foránea en la tabla de tickets, cubiertos por índices compuestos existentes. Las tablas de solicitudes y de historial de acceso no presentan redundancia de este tipo. Véase D9 en 7.1. |
| Tipos numéricos y de fecha mezclados. | **Parcialmente resuelto.** Todas las fechas son `DATETIME`. Persiste la mezcla de enteros con y sin signo en dos columnas. |

---

## 3. Reglas de integridad referencial y evolución del esquema

### 3.1 Claves primarias y naturales

- Todas las tablas tienen clave primaria. Veinte usan clave sustituta entera; dos usan clave compuesta.
- Las claves naturales con unicidad son los folios de ticket, solicitud y salida; el correo y el número de empleado; y los nombres de catálogo.
- Las tablas de unión usan clave compuesta: artículo y empleado en los votos; categoría y ámbito en los ámbitos.

### 3.2 Políticas referenciales

De las 46 claves foráneas, la distribución por regla de borrado es la siguiente:

| Regla | Cantidad | Uso predominante | Justificación |
|---|---:|---|---|
| RESTRICT | 25 | Catálogos y entidades operativas: tickets, movimientos, salidas y solicitudes hacia sus referencias. | Impide borrar un registro con dependencias. Preserva la trazabilidad. |
| SET NULL | 12 | Referencias de auditoría de actor: quien creó, editó, subió, anuló, registró o aprobó un hecho, y sucursales de origen y destino del kárdex. | Conserva el hecho cuando el actor o la sucursal desaparecen del catálogo. |
| CASCADE | 8 | Detalle y evidencia dependiente de su padre. | El detalle no tiene sentido sin su cabecera. |
| NO ACTION | 1 | Referencia del empleado hacia la dirección. | Comportamiento por defecto del motor. Candidato a unificación con RESTRICT. |

**Referencias en cascada (8).** Se eliminan con su padre:

- Votos de artículo, al eliminar el artículo o el empleado votante.
- Ámbitos de categoría, al eliminar la categoría.
- Historial de acceso, al eliminar el empleado.
- Cambios de salida, al eliminar la salida.
- Renglones de solicitud, al eliminar la solicitud.
- Evidencias de ticket e historial de ticket, al eliminar el ticket.

**Referencias con anulación (12).** Se ponen en nulo al eliminar la referencia de auditoría. Las sucursales de origen y destino del kárdex también usan esta regla. Un borrado de sucursal dejaría los movimientos sin ubicación, lo que contradice la inmutabilidad del kárdex. Véase 7.2.

**Tensiones con la auditoría.** Las reglas en cascada y de anulación permiten, a nivel de base de datos, borrados que la aplicación no ejecuta. La baja lógica de empleados es la práctica operativa, pero no está impuesta por el esquema.

### 3.3 Restricciones de dominio

Las 20 restricciones `CHECK` verificadas en la base viva se agrupan así:

| Grupo | Restricciones | Regla |
|---|---:|---|
| Exclusividad entre referencia y texto de respaldo | 4 | Un participante de una salida puede tener referencia a catálogo o texto, como máximo uno. Un movimiento no referencia solicitud y salida a la vez. |
| Dominio numérico | 4 | Stock no negativo; cantidades de movimientos y renglones positivas; cantidad aprobada entre cero y la solicitada. |
| Aritmética del kárdex | 1 | En entradas, saldo nuevo igual a saldo anterior más cantidad; en salidas, la relación inversa. Ajustes: sin verificación (véase 3.4). |
| Coherencia temporal y de estado | 5 | Acceso con salida no anterior a entrada; solicitud en proceso sin fecha de atención y viceversa; calificación solo en estatus Resuelto; calificación entre 1 y 5; resolución no anterior al alta. |
| Rutas | 2 | Origen y destino distintos en salidas y en solicitudes. |
| Unidades | 2 | Pieza en almacén o asignada a una salida, nunca ambas ni ninguna; número de serie no vacío. |
| Baja lógica | 1 | Un empleado eliminado tiene fecha de baja, y uno vigente no la tiene. |
| Motivo | 1 | El motivo de una anulación tiene longitud mínima. |

Las 13 restricciones `UNIQUE` completan el control de dominio. Los enumerados, 9 conjuntos de valores en 13 columnas, están declarados por columna y no en tablas de catálogo; un nuevo valor exige una migración.

### 3.4 Cuadre de inventario y trazabilidad histórica

**Regla de cuadre.** El stock de un insumo debe igualar las entradas menos las salidas, más o menos los ajustes con signo. Es la regla de negocio que sustenta el kárdex. La base de datos no la verifica en su totalidad. Solo verifica la aritmética fila por fila y la no negatividad del stock. La aplicación mantiene la instantánea del stock en la misma transacción que escribe el movimiento.

**Ajustes sin verificación.** La restricción de aritmética exige cuadre para entradas y salidas, pero la alternativa para ajustes es incondicional. Un ajuste puede registrar cualquier saldo nuevo sin violar el esquema. Hay siete movimientos de ajuste en la base.

**Continuidad del kárdex (resultado de la auditoría).** Se verificó la cadena de saldos por insumo, en tres órdenes posibles, con consultas agregadas de solo lectura:

| Criterio de orden | Rupturas de cadena | Insumos afectados |
|---|---:|---:|
| Identificador del movimiento | 4 | 1 |
| Fecha de registro y luego identificador | 43 | 24 |
| Fecha del hecho y luego identificador | 13 | 5 |

Ordenados por identificador, la cadena es continua salvo en un insumo, y el último saldo de ese insumo no coincide con su stock actual. Ordenados por fecha de registro, aparecen 43 rupturas. Esto indica que la marca temporal de registro no refleja el orden en que se calcularon los saldos. La base no tiene una columna de secuencia por insumo, así que el orden de identificador es la única referencia de cadena.

Las causas no están determinadas. Pueden ser correcciones de entradas que recalculan saldos posteriores, fechas retroactivas o escrituras fuera de la transacción de inventario. Investigarlo requiere el historial de operaciones de la aplicación, no solo el esquema. Véase 7.1 y 7.3.

**Observaciones del inventario.** Del total de 135 insumos, 129 tienen movimientos y 6 no. Hay 22 insumos con stock cero y 48 con stock uno. El umbral de stock crítico es 1 (constante `STOCK_BAJO`), por lo que 70 insumos, más de la mitad, están en alerta permanente. Es una observación operativa que conviene revisar con el área de inventario.

**Trazabilidad histórica.** Cada hecho relevante tiene su registro:

- Salidas internas, con anulaciones y cambios de fecha como entidades separadas.
- Movimientos de inventario, con saldos antes y después.
- Historial de tickets, con actor, campo, valor anterior y valor nuevo.
- Historial de accesos, con entrada y salida de sesión.
- Votos de artículos, con un voto por empleado.

### 3.5 Evolución del esquema

El esquema de referencia es el resultado acumulado de 15 migraciones. La tabla resume su efecto:

| Migración | Efecto principal |
|---|---|
| 001 | Agrega estado y motivo de anulación a las salidas internas. Se reubica en 007. |
| 002 | Agrega baja lógica de empleados: indicador, fecha y responsable. |
| 003 | Crea la tabla de cambios de salida. |
| 004 | Agrega la etiqueta de insumo. |
| 005 | Integridad fase 1: cambia las claves foráneas a restringidas, y agrega restricciones de dominio y unicidad. |
| 006 | Normalización fase 2: crea los ámbitos de categoría y elimina sus banderas; crea las evidencias de ticket; convierte la aprobación de renglones en columna generada. |
| 007 | Normalización fase 3: crea la tabla de anulaciones y elimina de las salidas las columnas de anulación; ajusta tipos y valores por defecto de fechas y claves. |
| 008 | Crea la tabla de áreas y la relaciona con los departamentos. |
| 009 | Crea el control por unidad de insumo y la bandera de control de serie. |
| 010 | Agrega el tipo de evidencia (incidencia o solución). |
| 011 | Agrega el uso del movimiento (entrega o consumo interno). |
| 012 | Crea el catálogo de direcciones y la referencia desde el empleado. |
| 013 | Elimina la tabla de áreas y su relación con los departamentos. |
| 014 | Agrega la fecha de última sincronización de la fotografía del empleado. |
| 015 | Agrega el contenido textual de los manuales y crea los artículos de conocimiento y sus votos. |

**Columnas y tablas eliminadas.** Se eliminaron las banderas de ámbito de la categoría, la columna de aprobación almacenada de los renglones (reemplazada por una columna generada), las columnas de anulación de la salida interna, la tabla de áreas y su relación con los departamentos.

**Columnas y tablas agregadas.** Se agregaron las tablas de ámbitos, evidencias, anulaciones, unidades, direcciones, artículos y votos, y las columnas de baja lógica, etiqueta, tipo de evidencia, uso, fotografía y contenido textual.

**Historial de tablas con clave foránea.** Las tablas de historial de acceso y de historial de tickets tienen claves foráneas formales hacia el empleado y el ticket, respectivamente. No se encontraron tablas de historial sin clave foránea.

---

## 4. Diccionario de datos técnico

El diccionario describe cada entidad por sus atributos, tipos, restricciones y función. Se generó desde los metadatos de la base viva. Las dos columnas de credenciales y control de sesión de la tabla de empleados se omiten por política.

En la columna de restricciones aparecen las claves, las referencias, la unicidad, la nulabilidad y los nombres de las restricciones `CHECK` que mencionan el atributo.

### articulo_conocimiento

Artículo de la base de conocimiento.

| Atributo | Tipo | Nulo | Restricciones | Función |
|---|---|:---:|---|---|
| id_articulo | int | no | PK | Artículo de conocimiento. |
| titulo | varchar(200) | no | — | Título del artículo. |
| resumen | varchar(300) | sí | — | Resumen para listados. |
| contenido | mediumtext | no | — | Cuerpo del artículo. |
| etiquetas | varchar(255) | sí | — | Términos de búsqueda en texto libre; no se normalizan. |
| id_categoria | int | no | FK → categoria.id_categoria (RESTRICT) | Categoría del artículo. |
| publicado | tinyint(1) | no | — | Indica si el artículo está publicado. |
| vistas | int unsigned | no | — | Contador de consultas del artículo. |
| creado_por | int | sí | FK → empleado.id_empleado (SET NULL) | Empleado que creó el artículo. |
| editado_por | int | sí | FK → empleado.id_empleado (SET NULL) | Empleado que editó por última vez el artículo. |
| fecha_creacion | datetime | no | — | Fecha de creación del registro. |
| fecha_cambio | datetime | no | — | Fecha de la última modificación. |

### articulo_voto

Voto de utilidad de un empleado sobre un artículo.

| Atributo | Tipo | Nulo | Restricciones | Función |
|---|---|:---:|---|---|
| id_articulo | int | no | PK compuesta; FK → articulo_conocimiento.id_articulo (CASCADE) | Artículo votado. |
| id_empleado | int | no | PK compuesta; FK → empleado.id_empleado (CASCADE) | Empleado que emite el voto. |
| util | tinyint(1) | no | — | Voto: 1 = útil, 0 = no útil. |
| fecha | datetime | no | — | Momento del voto. |

### categoria

Clasificación común de tickets, insumos y manuales.

| Atributo | Tipo | Nulo | Restricciones | Función |
|---|---|:---:|---|---|
| id_categoria | int | no | PK | Categoría asignada. |
| nombre_categoria | varchar(100) | no | UNIQUE | Nombre de la categoría (único). |

### categoria_ambito

Módulos en los que una categoría está disponible.

| Atributo | Tipo | Nulo | Restricciones | Función |
|---|---|:---:|---|---|
| id_categoria | int | no | PK compuesta; FK → categoria.id_categoria (CASCADE) | Categoría a la que aplica el ámbito. |
| ambito | ENUM(ticket, insumo, manual) | no | PK compuesta | Módulo en el que la categoría está disponible. |

### departamento

Área de adscripción del empleado.

| Atributo | Tipo | Nulo | Restricciones | Función |
|---|---|:---:|---|---|
| id_departamento | int | no | PK | Departamento de adscripción. |
| nombre_departamento | varchar(100) | no | UNIQUE | Nombre del departamento (único). |

### direccion

Catálogo de direcciones de referencia de los empleados.

| Atributo | Tipo | Nulo | Restricciones | Función |
|---|---|:---:|---|---|
| id_direccion | int | no | PK | Dirección de referencia. |
| nombre_direccion | varchar(100) | no | UNIQUE | Nombre de la dirección (único). |

### empleado

Persona registrada en el sistema.

| Atributo | Tipo | Nulo | Restricciones | Función |
|---|---|:---:|---|---|
| id_empleado | int | no | PK | Identificador del empleado. |
| num_empleado | varchar(20) | sí | UNIQUE | Número de empleado (único). |
| nombre | varchar(50) | no | — | Nombre de pila. |
| ap_paterno | varchar(50) | no | — | Primer apellido. |
| ap_materno | varchar(50) | sí | — | Segundo apellido. |
| email | varchar(100) | no | UNIQUE | Correo institucional (único). |
| estatus | ENUM(Activo, Inactivo) | no | — | Activo o Inactivo para el acceso. |
| id_rol | int | no | FK → rol.id_rol (RESTRICT) | Rol asignado. |
| id_departamento | int | no | FK → departamento.id_departamento (RESTRICT) | Departamento de adscripción. |
| id_sucursal | int | sí | FK → sucursal.id_sucursal (RESTRICT) | Sucursal de adscripción. |
| eliminado | tinyint(1) | no | CHECK chk_emp_baja | Indicador de baja lógica (1 = dado de baja). |
| fecha_eliminacion | datetime | sí | CHECK chk_emp_baja | Momento de la baja lógica. |
| id_elimino | int | sí | FK → empleado.id_empleado (SET NULL) | Empleado que realizó la baja lógica. |
| id_direccion | int | sí | FK → direccion.id_direccion (NO ACTION) | Dirección de referencia del empleado. |
| foto_actualizada | datetime | sí | — | Última sincronización de la fotografía. |

### historial_acceso

Registro de sesiones de cada empleado.

| Atributo | Tipo | Nulo | Restricciones | Función |
|---|---|:---:|---|---|
| id_acceso | int | no | PK | Identificador de la sesión. |
| id_empleado | int | no | FK → empleado.id_empleado (CASCADE) | Empleado titular de la sesión. |
| fecha_entrada | datetime | sí | CHECK chk_acceso_fechas | Inicio de la sesión. |
| fecha_salida | datetime | sí | CHECK chk_acceso_fechas | Fin de la sesión; vacío si sigue abierta o fue depurada. |

### insumo

Artículo de inventario con existencias.

| Atributo | Tipo | Nulo | Restricciones | Función |
|---|---|:---:|---|---|
| id_insumo | int | no | PK | Insumo referenciado. |
| num_serie | varchar(100) | sí | — | Número de serie del atributo heredado (pendiente de retiro; véase la sección 2.6). |
| etiqueta | varchar(50) | sí | — | Etiqueta corta de identificación del insumo. |
| control_serie | tinyint(1) | no | — | Indica si el insumo se controla pieza por pieza. |
| nombre | varchar(150) | no | — | Nombre comercial del insumo. |
| descripcion | text | sí | — | Descripción libre. |
| marca | varchar(100) | sí | — | Marca del insumo. |
| modelo | varchar(100) | sí | — | Modelo del insumo. |
| stock | int | no | CHECK chk_stock | Existencia actual; instantánea del kárdex. |
| estado | ENUM(Excelente, Bueno, Regular, Malo, Dañado) | sí | — | Condición física heredada (pendiente de retiro). |
| id_categoria | int | no | FK → categoria.id_categoria (RESTRICT) | Categoría asignada. |
| imagen_url | varchar(255) | sí | — | Ruta relativa de la imagen. |
| created_at | datetime | no | — | Fecha de creación del registro. |
| updated_at | datetime | no | — | Fecha de la última actualización. |
| activo | tinyint(1) | no | — | Indica si el insumo está habilitado para su uso. |
| visible_publico | tinyint(1) | no | — | Indica si el insumo aparece en la consulta abierta. |

### insumo_unidad

Pieza individual con número de serie, para insumos con control por unidad.

| Atributo | Tipo | Nulo | Restricciones | Función |
|---|---|:---:|---|---|
| id_unidad | int | no | PK | Identificador interno (clave primaria). |
| id_insumo | int | no | FK → insumo.id_insumo (RESTRICT); UNIQUE (id_insumo, num_serie) | Insumo referenciado. |
| num_serie | varchar(100) | no | UNIQUE (id_insumo, num_serie); CHECK chk_unidad_serie | Número de serie de la pieza (único por insumo). |
| estado | ENUM(Excelente, Bueno, Regular, Malo, Dañado) | no | — | Condición de la pieza. |
| en_almacen | tinyint(1) | no | CHECK chk_unidad_almacen | Indica si la pieza está en almacén (1) o asignada a una salida (0). |
| id_mov_entrada | int | sí | FK → movimiento_inventario.id_movimiento (RESTRICT) | Movimiento de entrada que originó la pieza. |
| id_mov_salida | int | sí | FK → movimiento_inventario.id_movimiento (RESTRICT); CHECK chk_unidad_almacen | Movimiento de salida que retiró la pieza. |
| fecha_alta | datetime | no | — | Momento del alta de la pieza. |

### manual

Documento técnico en PDF con su texto de búsqueda.

| Atributo | Tipo | Nulo | Restricciones | Función |
|---|---|:---:|---|---|
| id_manual | int | no | PK | Identificador interno (clave primaria). |
| nombre | varchar(150) | no | — | Nombre de pila. |
| descripcion | text | sí | — | Descripción libre. |
| version | varchar(20) | sí | — | Versión del manual. |
| subido_por | int | sí | FK → empleado.id_empleado (SET NULL) | Empleado que cargó el manual. |
| fecha_subida | datetime | sí | — | Fecha de carga o de apertura del registro. |
| fecha_cambio | datetime | sí | — | Fecha de la última modificación del manual. |
| ruta_pdf | varchar(255) | no | — | Ruta relativa del archivo PDF, fuera de la base. |
| contenido_texto | mediumtext | sí | — | Texto extraído del PDF para la búsqueda. |
| id_categoria | int | no | FK → categoria.id_categoria (RESTRICT) | Categoría del manual. |

### movimiento_inventario

Entrada, salida o ajuste del kárdex.

| Atributo | Tipo | Nulo | Restricciones | Función |
|---|---|:---:|---|---|
| id_movimiento | int | no | PK | Identificador interno (clave primaria). |
| id_insumo | int | no | FK → insumo.id_insumo (RESTRICT) | Insumo referenciado. |
| tipo | ENUM(Entrada, Salida, Ajuste) | no | CHECK chk_mi_aritmetica | Entrada, salida o ajuste. |
| uso | ENUM(entrega, soporte_interno) | no | — | Entrega a usuario o consumo interno de soporte. |
| cantidad | int | no | CHECK chk_mi_aritmetica; CHECK chk_mi_cantidad | Cantidad del renglón o del movimiento. |
| stock_anterior | int | no | CHECK chk_mi_aritmetica | Saldo antes del movimiento. |
| stock_nuevo | int | no | CHECK chk_mi_aritmetica | Saldo después del movimiento. |
| id_sucursal_origen | int | sí | FK → sucursal.id_sucursal (SET NULL) | Sucursal de origen. |
| id_sucursal_destino | int | sí | FK → sucursal.id_sucursal (SET NULL) | Sucursal de destino. |
| id_solicitud | int | sí | FK → solicitud.id_solicitud (RESTRICT); CHECK chk_mi_origen_doc | Solicitud que originó el movimiento. |
| id_salida | int | sí | FK → salida_interna.id_salida (RESTRICT); CHECK chk_mi_origen_doc | Salida interna que originó el movimiento. |
| id_empleado | int | sí | FK → empleado.id_empleado (SET NULL) | Empleado responsable del movimiento. |
| motivo | varchar(500) | sí | — | Justificación escrita del hecho. |
| fecha | datetime | no | — | Fecha del efecto del movimiento; puede ser retroactiva. |
| fecha_registro | datetime | no | — | Momento de captura del movimiento en el sistema. |

### rol

Nivel de acceso del empleado.

| Atributo | Tipo | Nulo | Restricciones | Función |
|---|---|:---:|---|---|
| id_rol | int | no | PK | Rol asignado. |
| nombre_rol | varchar(50) | no | UNIQUE | Nombre del rol (único). |

### salida_anulacion

Registro de anulación de una salida.

| Atributo | Tipo | Nulo | Restricciones | Función |
|---|---|:---:|---|---|
| id_salida | int | no | PK; FK → salida_interna.id_salida (RESTRICT) | Salida anulada (clave primaria y referencia). |
| motivo | varchar(500) | no | CHECK chk_anul_motivo | Motivo de la anulación. |
| id_anulo | int | sí | FK → empleado.id_empleado (SET NULL) | Empleado que anuló la salida. |
| fecha | datetime | no | — | Momento de la anulación. |

### salida_cambio

Registro de corrección de fecha de una salida.

| Atributo | Tipo | Nulo | Restricciones | Función |
|---|---|:---:|---|---|
| id_cambio | int | no | PK | Identificador interno (clave primaria). |
| id_salida | int | no | FK → salida_interna.id_salida (CASCADE) | Salida interna referenciada. |
| campo | varchar(40) | no | — | Nombre del campo corregido. |
| valor_anterior | varchar(255) | sí | — | Valor antes de la corrección. |
| valor_nuevo | varchar(255) | sí | — | Valor después de la corrección. |
| motivo | varchar(500) | no | — | Justificación escrita del hecho. |
| id_empleado | int | sí | FK → empleado.id_empleado (SET NULL) | Empleado que realizó la corrección. |
| fecha | datetime | no | — | Momento de la corrección. |

### salida_interna

Entrega de insumos, con o sin solicitud previa.

| Atributo | Tipo | Nulo | Restricciones | Función |
|---|---|:---:|---|---|
| id_salida | int | no | PK | Salida interna referenciada. |
| folio_salida | varchar(20) | no | UNIQUE | Folio único de la salida. |
| fecha | datetime | no | — | Fecha de la salida. |
| prioridad | ENUM(Baja, Media, Alta, Urgente) | no | — | Prioridad de atención. |
| id_sucursal_origen | int | sí | FK → sucursal.id_sucursal (RESTRICT); CHECK chk_sal_ruta | Sucursal de origen. |
| id_sucursal_destino | int | sí | FK → sucursal.id_sucursal (RESTRICT); CHECK chk_sal_destino; CHECK chk_sal_ruta | Sucursal de destino. |
| destino_texto | varchar(200) | sí | CHECK chk_sal_destino | Texto de respaldo cuando no existe el destino en catálogo. |
| id_solicitante | int | sí | FK → empleado.id_empleado (RESTRICT); CHECK chk_sal_solicitante | Empleado solicitante de la salida. |
| solicitante_texto | varchar(200) | sí | CHECK chk_sal_solicitante | Texto de respaldo cuando no existe el solicitante en catálogo. |
| id_responsable | int | sí | FK → empleado.id_empleado (RESTRICT); CHECK chk_sal_responsable | Empleado responsable de la entrega. |
| responsable_texto | varchar(200) | sí | CHECK chk_sal_responsable | Texto de respaldo cuando no existe el responsable en catálogo. |
| justificacion | text | sí | — | Motivo de la entrega. |
| id_registro | int | sí | FK → empleado.id_empleado (SET NULL) | Empleado que registró la salida. |
| fecha_registro | datetime | no | — | Momento de captura en el sistema. |

### solicitud

Pedido de insumos de un empleado, con aprobación por ítem.

| Atributo | Tipo | Nulo | Restricciones | Función |
|---|---|:---:|---|---|
| id_solicitud | int | no | PK | Solicitud a la que pertenece. |
| folio_solicitud | varchar(20) | no | UNIQUE | Folio único de la solicitud. |
| fecha | datetime | no | — | Fecha de la solicitud. |
| estatus | ENUM(En proceso, Aceptado, Rechazado) | no | CHECK chk_sol_atencion | Estado de la solicitud. |
| prioridad | ENUM(Baja, Media, Alta, Urgente) | no | — | Prioridad de atención. |
| id_empleado | int | no | FK → empleado.id_empleado (RESTRICT) | Empleado solicitante. |
| id_sucursal_origen | int | sí | FK → sucursal.id_sucursal (RESTRICT); CHECK chk_sol_ruta | Sucursal de origen. |
| id_sucursal_destino | int | sí | FK → sucursal.id_sucursal (RESTRICT); CHECK chk_sol_ruta | Sucursal de destino. |
| fecha_atencion | datetime | sí | CHECK chk_sol_atencion | Momento en que la solicitud fue atendida. |
| observacion | text | sí | — | Observación del personal de soporte. |
| observacion_por | int | sí | FK → empleado.id_empleado (SET NULL) | Empleado que registró la observación. |
| observacion_fecha | datetime | sí | — | Momento de la observación. |

### solicitud_insumo

Renglón de una solicitud: insumo, cantidad solicitada y cantidad aprobada.

| Atributo | Tipo | Nulo | Restricciones | Función |
|---|---|:---:|---|---|
| id_solicitud_insumo | int | no | PK | Identificador interno (clave primaria). |
| id_solicitud | int | no | FK → solicitud.id_solicitud (CASCADE); UNIQUE (id_solicitud, id_insumo) | Solicitud a la que pertenece. |
| id_insumo | int | no | FK → insumo.id_insumo (RESTRICT); UNIQUE (id_solicitud, id_insumo) | Insumo referenciado. |
| descripcion | text | sí | — | Descripción libre del renglón. |
| cantidad | int | no | CHECK chk_si_aprobada; CHECK chk_si_cantidad | Cantidad solicitada. |
| cantidad_aprobada | int | sí | CHECK chk_si_aprobada | Cantidad aprobada; vacía si aún no hay decisión. |
| aprobado | tinyint(1) | sí | columna generada | Derivado: 1 si la cantidad aprobada es positiva; vacío si no hay decisión. |

### sucursal

Ubicación operativa: sucursal o centro de distribución.

| Atributo | Tipo | Nulo | Restricciones | Función |
|---|---|:---:|---|---|
| id_sucursal | int | no | PK | Sucursal de adscripción. |
| nombre_sucursal | varchar(100) | no | UNIQUE | Nombre de la sucursal (único). |

### ticket

Solicitud de soporte técnico con folio propio.

| Atributo | Tipo | Nulo | Restricciones | Función |
|---|---|:---:|---|---|
| id_ticket | int | no | PK | Ticket al que pertenece. |
| folio_ticket | varchar(20) | no | UNIQUE | Folio único del ticket (prefijo, periodo y consecutivo). |
| titulo | varchar(150) | no | — | Asunto del ticket. |
| descripcion | text | no | — | Descripción del problema reportado. |
| fecha_subido | datetime | sí | CHECK chk_ticket_cierre | Apertura del ticket. |
| fecha_resuelto | datetime | sí | CHECK chk_ticket_cierre | Momento de resolución. |
| estatus | ENUM(En proceso, Resuelto, No Resuelto, Cancelado) | no | CHECK chk_ticket_calif_estatus | Estado del ticket. |
| prioridad | ENUM(Baja, Media, Alta, Urgente) | no | — | Prioridad de atención. |
| comentarios | text | sí | — | Campo único de comentarios vigentes. |
| id_empleado | int | no | FK → empleado.id_empleado (RESTRICT) | Empleado que levanta el ticket. |
| id_categoria | int | no | FK → categoria.id_categoria (RESTRICT) | Categoría asignada. |
| id_tecnico | int | sí | FK → empleado.id_empleado (RESTRICT) | Técnico asignado; dato de seguimiento, sin permisos adicionales. |
| calificacion | tinyint | sí | CHECK chk_ticket_calif; CHECK chk_ticket_calif_estatus | Calificación de 1 a 5 de la atención. |

### ticket_evidencia

Archivo adjunto a un ticket, de incidencia o de solución.

| Atributo | Tipo | Nulo | Restricciones | Función |
|---|---|:---:|---|---|
| id_evidencia | int | no | PK | Identificador interno (clave primaria). |
| id_ticket | int | no | FK → ticket.id_ticket (CASCADE); UNIQUE (id_ticket, nombre_archivo) | Ticket al que pertenece la evidencia. |
| nombre_archivo | varchar(255) | no | UNIQUE (id_ticket, nombre_archivo) | Nombre del archivo de evidencia. |
| tipo_mime | varchar(100) | sí | — | Tipo MIME verificado del archivo. |
| tipo | ENUM(incidencia, solucion) | no | — | Tipo del registro (véase la columna de tipos). |
| tamano_bytes | int unsigned | sí | — | Tamaño del archivo en bytes. |
| id_subio | int | sí | FK → empleado.id_empleado (SET NULL) | Empleado que subió la evidencia. |
| fecha_subida | datetime | no | — | Fecha de carga o de apertura del registro. |

### ticket_historial

Registro de cambios de campo de un ticket.

| Atributo | Tipo | Nulo | Restricciones | Función |
|---|---|:---:|---|---|
| id_historial | int | no | PK | Identificador interno (clave primaria). |
| id_ticket | int | no | FK → ticket.id_ticket (CASCADE) | Ticket al que pertenece. |
| id_empleado | int | no | FK → empleado.id_empleado (RESTRICT) | Empleado que realizó el cambio. |
| campo_cambiado | varchar(60) | no | — | Nombre del campo modificado del ticket. |
| valor_anterior | text | sí | — | Valor del campo antes del cambio. |
| valor_nuevo | text | sí | — | Valor del campo después del cambio. |
| fecha | datetime | no | — | Momento del cambio. |

---

## 5. Diagrama entidad-relación

El diagrama muestra las entidades principales y sus cardinalidades. No incluye atributos de credenciales ni de control de sesión.

```mermaid
erDiagram
    ROL ||--o{ EMPLEADO : asigna
    DEPARTAMENTO ||--o{ EMPLEADO : agrupa
    SUCURSAL ||--o{ EMPLEADO : ubica
    DIRECCION ||--o{ EMPLEADO : registra
    EMPLEADO ||--o{ HISTORIAL_ACCESO : genera
    CATEGORIA ||--o{ CATEGORIA_AMBITO : define
    CATEGORIA ||--o{ TICKET : clasifica
    CATEGORIA ||--o{ INSUMO : clasifica
    CATEGORIA ||--o{ MANUAL : clasifica
    CATEGORIA ||--o{ ARTICULO_CONOCIMIENTO : clasifica
    EMPLEADO ||--o{ TICKET : levanta
    EMPLEADO ||--o{ TICKET : atiende
    TICKET ||--o{ TICKET_HISTORIAL : audita
    TICKET ||--o{ TICKET_EVIDENCIA : adjunta
    EMPLEADO ||--o{ SOLICITUD : realiza
    SUCURSAL ||--o{ SOLICITUD : origen_destino
    SOLICITUD ||--|{ SOLICITUD_INSUMO : contiene
    INSUMO ||--o{ SOLICITUD_INSUMO : se_pide
    INSUMO ||--o{ UNIDAD_INSUMO : individualiza
    INSUMO ||--o{ MOVIMIENTO_INVENTARIO : registra
    SOLICITUD ||--o{ MOVIMIENTO_INVENTARIO : origina
    SALIDA_INTERNA ||--o{ MOVIMIENTO_INVENTARIO : origina
    SALIDA_INTERNA ||--o{ SALIDA_ANULACION : puede_anularse
    SALIDA_INTERNA ||--o{ SALIDA_CAMBIO : corrige
    EMPLEADO ||--o{ SALIDA_INTERNA : solicita
    SUCURSAL ||--o{ SALIDA_INTERNA : ruta
    SUCURSAL ||--o{ MOVIMIENTO_INVENTARIO : ubica
    ARTICULO_CONOCIMIENTO ||--o{ ARTICULO_VOTO : recibe
    EMPLEADO ||--o{ ARTICULO_VOTO : emite
```

---

## 6. Especificación del modelo en DBML

La definición siguiente se generó desde la base viva. Omite las dos columnas de credenciales y control de sesión. Los tipos ENUM se declaran como bloques `Enum` independientes, y las restricciones de unicidad aparecen en un bloque `indexes`. Las restricciones `CHECK` no forman parte del DBML; están documentadas en la sección 3.3.

Las columnas marcadas como *sin signo* son enteros `int unsigned` en la base. Las columnas marcadas como *columna generada* se calculan a partir de otra y no se escriben directamente.

```dbml
Enum enum_ticket_insumo_manual {
  "ticket"
  "insumo"
  "manual"
}

Enum enum_activo_inactivo {
  "Activo"
  "Inactivo"
}

Enum enum_excelente_bueno_regular_malo_danado {
  "Excelente"
  "Bueno"
  "Regular"
  "Malo"
  "Dañado"
}

Enum enum_entrada_salida_ajuste {
  "Entrada"
  "Salida"
  "Ajuste"
}

Enum enum_entrega_soporte_interno {
  "entrega"
  "soporte_interno"
}

Enum enum_baja_media_alta_urgente {
  "Baja"
  "Media"
  "Alta"
  "Urgente"
}

Enum enum_en_proceso_aceptado_rechazado {
  "En proceso"
  "Aceptado"
  "Rechazado"
}

Enum enum_en_proceso_resuelto_no_resuelto_cancelado {
  "En proceso"
  "Resuelto"
  "No Resuelto"
  "Cancelado"
}

Enum enum_incidencia_solucion {
  "incidencia"
  "solucion"
}

Table articulo_conocimiento {
  id_articulo int [pk, increment, not null]
  titulo varchar [not null]
  resumen varchar
  contenido mediumtext [not null]
  etiquetas varchar
  id_categoria int [not null, ref: > categoria.id_categoria]
  publicado tinyint [not null, note: 'booleano 0/1']
  vistas int [not null, note: 'sin signo']
  creado_por int [ref: > empleado.id_empleado]
  editado_por int [ref: > empleado.id_empleado]
  fecha_creacion datetime [not null]
  fecha_cambio datetime [not null]
}

Table articulo_voto {
  id_articulo int [pk, not null, ref: > articulo_conocimiento.id_articulo]
  id_empleado int [pk, not null, ref: > empleado.id_empleado]
  util tinyint [not null, note: 'booleano 0/1']
  fecha datetime [not null]
}

Table categoria {
  id_categoria int [pk, increment, not null]
  nombre_categoria varchar [not null]

  indexes {
    (nombre_categoria) [unique]
  }
}

Table categoria_ambito {
  id_categoria int [pk, not null, ref: > categoria.id_categoria]
  ambito enum_ticket_insumo_manual [pk, not null]
}

Table departamento {
  id_departamento int [pk, increment, not null]
  nombre_departamento varchar [not null]

  indexes {
    (nombre_departamento) [unique]
  }
}

Table direccion {
  id_direccion int [pk, increment, not null]
  nombre_direccion varchar [not null]

  indexes {
    (nombre_direccion) [unique]
  }
}

Table empleado {
  id_empleado int [pk, increment, not null]
  num_empleado varchar
  nombre varchar [not null]
  ap_paterno varchar [not null]
  ap_materno varchar
  email varchar [not null]
  estatus enum_activo_inactivo [not null]
  id_rol int [not null, ref: > rol.id_rol]
  id_departamento int [not null, ref: > departamento.id_departamento]
  id_sucursal int [ref: > sucursal.id_sucursal]
  eliminado tinyint [not null, note: 'booleano 0/1']
  fecha_eliminacion datetime
  id_elimino int [ref: > empleado.id_empleado]
  id_direccion int [ref: > direccion.id_direccion]
  foto_actualizada datetime

  indexes {
    (email) [unique]
    (num_empleado) [unique]
  }
}

Table historial_acceso {
  id_acceso int [pk, increment, not null]
  id_empleado int [not null, ref: > empleado.id_empleado]
  fecha_entrada datetime
  fecha_salida datetime
}

Table insumo {
  id_insumo int [pk, increment, not null]
  num_serie varchar
  etiqueta varchar
  control_serie tinyint [not null, note: 'booleano 0/1']
  nombre varchar [not null]
  descripcion text
  marca varchar
  modelo varchar
  stock int [not null]
  estado enum_excelente_bueno_regular_malo_danado
  id_categoria int [not null, ref: > categoria.id_categoria]
  imagen_url varchar
  created_at datetime [not null]
  updated_at datetime [not null]
  activo tinyint [not null, note: 'booleano 0/1']
  visible_publico tinyint [not null, note: 'booleano 0/1']
}

Table insumo_unidad {
  id_unidad int [pk, increment, not null]
  id_insumo int [not null, ref: > insumo.id_insumo]
  num_serie varchar [not null]
  estado enum_excelente_bueno_regular_malo_danado [not null]
  en_almacen tinyint [not null, note: 'booleano 0/1']
  id_mov_entrada int [ref: > movimiento_inventario.id_movimiento]
  id_mov_salida int [ref: > movimiento_inventario.id_movimiento]
  fecha_alta datetime [not null]

  indexes {
    (id_insumo, num_serie) [unique]
  }
}

Table manual {
  id_manual int [pk, increment, not null]
  nombre varchar [not null]
  descripcion text
  version varchar
  subido_por int [ref: > empleado.id_empleado]
  fecha_subida datetime
  fecha_cambio datetime
  ruta_pdf varchar [not null]
  contenido_texto mediumtext
  id_categoria int [not null, ref: > categoria.id_categoria]
}

Table movimiento_inventario {
  id_movimiento int [pk, increment, not null]
  id_insumo int [not null, ref: > insumo.id_insumo]
  tipo enum_entrada_salida_ajuste [not null]
  uso enum_entrega_soporte_interno [not null]
  cantidad int [not null]
  stock_anterior int [not null]
  stock_nuevo int [not null]
  id_sucursal_origen int [ref: > sucursal.id_sucursal]
  id_sucursal_destino int [ref: > sucursal.id_sucursal]
  id_solicitud int [ref: > solicitud.id_solicitud]
  id_salida int [ref: > salida_interna.id_salida]
  id_empleado int [ref: > empleado.id_empleado]
  motivo varchar
  fecha datetime [not null]
  fecha_registro datetime [not null]
}

Table rol {
  id_rol int [pk, increment, not null]
  nombre_rol varchar [not null]

  indexes {
    (nombre_rol) [unique]
  }
}

Table salida_anulacion {
  id_salida int [pk, not null, ref: > salida_interna.id_salida]
  motivo varchar [not null]
  id_anulo int [ref: > empleado.id_empleado]
  fecha datetime [not null]
}

Table salida_cambio {
  id_cambio int [pk, increment, not null]
  id_salida int [not null, ref: > salida_interna.id_salida]
  campo varchar [not null]
  valor_anterior varchar
  valor_nuevo varchar
  motivo varchar [not null]
  id_empleado int [ref: > empleado.id_empleado]
  fecha datetime [not null]
}

Table salida_interna {
  id_salida int [pk, increment, not null]
  folio_salida varchar [not null]
  fecha datetime [not null]
  prioridad enum_baja_media_alta_urgente [not null]
  id_sucursal_origen int [ref: > sucursal.id_sucursal]
  id_sucursal_destino int [ref: > sucursal.id_sucursal]
  destino_texto varchar
  id_solicitante int [ref: > empleado.id_empleado]
  solicitante_texto varchar
  id_responsable int [ref: > empleado.id_empleado]
  responsable_texto varchar
  justificacion text
  id_registro int [ref: > empleado.id_empleado]
  fecha_registro datetime [not null]

  indexes {
    (folio_salida) [unique]
  }
}

Table solicitud {
  id_solicitud int [pk, increment, not null]
  folio_solicitud varchar [not null]
  fecha datetime [not null]
  estatus enum_en_proceso_aceptado_rechazado [not null]
  prioridad enum_baja_media_alta_urgente [not null]
  id_empleado int [not null, ref: > empleado.id_empleado]
  id_sucursal_origen int [ref: > sucursal.id_sucursal]
  id_sucursal_destino int [ref: > sucursal.id_sucursal]
  fecha_atencion datetime
  observacion text
  observacion_por int [ref: > empleado.id_empleado]
  observacion_fecha datetime

  indexes {
    (folio_solicitud) [unique]
  }
}

Table solicitud_insumo {
  id_solicitud_insumo int [pk, increment, not null]
  id_solicitud int [not null, ref: > solicitud.id_solicitud]
  id_insumo int [not null, ref: > insumo.id_insumo]
  descripcion text
  cantidad int [not null]
  cantidad_aprobada int
  aprobado tinyint [note: 'booleano 0/1; columna generada']

  indexes {
    (id_solicitud, id_insumo) [unique]
  }
}

Table sucursal {
  id_sucursal int [pk, increment, not null]
  nombre_sucursal varchar [not null]

  indexes {
    (nombre_sucursal) [unique]
  }
}

Table ticket {
  id_ticket int [pk, increment, not null]
  folio_ticket varchar [not null]
  titulo varchar [not null]
  descripcion text [not null]
  fecha_subido datetime
  fecha_resuelto datetime
  estatus enum_en_proceso_resuelto_no_resuelto_cancelado [not null]
  prioridad enum_baja_media_alta_urgente [not null]
  comentarios text
  id_empleado int [not null, ref: > empleado.id_empleado]
  id_categoria int [not null, ref: > categoria.id_categoria]
  id_tecnico int [ref: > empleado.id_empleado]
  calificacion tinyint

  indexes {
    (folio_ticket) [unique]
  }
}

Table ticket_evidencia {
  id_evidencia int [pk, increment, not null]
  id_ticket int [not null, ref: > ticket.id_ticket]
  nombre_archivo varchar [not null]
  tipo_mime varchar
  tipo enum_incidencia_solucion [not null]
  tamano_bytes int [note: 'sin signo']
  id_subio int [ref: > empleado.id_empleado]
  fecha_subida datetime [not null]

  indexes {
    (id_ticket, nombre_archivo) [unique]
  }
}

Table ticket_historial {
  id_historial int [pk, increment, not null]
  id_ticket int [not null, ref: > ticket.id_ticket]
  id_empleado int [not null, ref: > empleado.id_empleado]
  campo_cambiado varchar [not null]
  valor_anterior text
  valor_nuevo text
  fecha datetime [not null]
}
```

---

## 7. Hallazgos de auditoría, divergencias y riesgos

### 7.1 Divergencias verificadas

| Id | Hallazgo | Evidencia | Severidad | Acción propuesta |
|---|---|---|---|---|
| D1 | **Formato del folio de período.** El comentario de la utilidad de folios dice `YYYYMMDD`, pero el código genera `YYYYMM`. | Comentario y código de la utilidad de folios. | Baja (documental) | Corregir el comentario y los documentos que mencionen el formato anterior. |
| D2 | **Esquema de referencia y base viva coinciden.** Las 22 tablas, columnas, claves foráneas, restricciones y la vista coinciden. No hay diferencias de tipo ni de cotejamiento entre columnas que se referencian. | Comparación automatizada de metadatos. | Ninguna | Regenerar el esquema de referencia tras cada migración. |
| D3 | **Atributos heredados del insumo.** Número de serie y estado coexisten con la tabla de unidades. | Columnas de la tabla de insumos. | Media | Migrar y retirar cuando el control por unidad cubra todos los casos. |
| D4 | **Comentarios del ticket como campo único.** Solo se guarda el valor vigente. | Columna de comentarios del ticket. | Media | Entidad propia de comentarios con autor y fecha. |
| D5 | **Ausencia de atributo de puesto.** El modelo no registra puesto, y el departamento no lo contiene. | Columnas de departamento y de empleado. | Baja | Definir si el dominio lo requiere; en ese caso, un catálogo de puestos. |
| D6 | **Esquema propuesto no alineado.** El archivo de diseño destino del repositorio tiene 19 tablas, frente a las 22 de la base. Omite la tabla de direcciones y las dos tablas de conocimiento. Usa enteros sin signo como norma, mientras la base usa enteros con signo. Además, su encabezado remite a un documento de normalización que fue retirado del repositorio. | Comparación del archivo propuesto con el esquema de referencia. | Media | Decidir si se conserva como propuesta, se actualiza a la base actual o se retira. Mientras tanto, no debe tomarse como fuente de verdad. |
| D7 | **Datos personales en un archivo de datos iniciales del repositorio.** El archivo de datos iniciales contiene una inserción de un registro de empleado con datos de contacto. No se reproduce aquí. | Revisión del contenido del archivo. | Alta (privacidad) | Retirar el dato del archivo y de su historial, o sustituirlo por datos ficticios. Véase 7.3. |
| D8 | **Inconsistencia en enteros.** Dos columnas son `int unsigned` y el resto `int` con signo. | Metadatos de columnas. | Baja | Estandarizar en la próxima migración, o documentar la excepción. |
| D9 | **Redundancia de índices en tickets.** Dos índices simples de clave foránea (empleado y técnico) son prefijos de índices compuestos ya existentes. | Metadatos de índices. | Baja (rendimiento) | Medir el uso antes de eliminarlos. Los índices compuestos existentes ya atienden la clave foránea. |
| D10 | **Ajustes sin verificación aritmética.** La restricción del kárdex no valida los movimientos de ajuste. | Definición de la restricción de aritmética. | Media | Ajustar la restricción para exigir el cálculo con signo, o registrar los ajustes como entradas y salidas. |
| D11 | **Cadena de saldos del kárdex sin secuencia explícita.** Ordenada por identificador, la cadena tiene cuatro rupturas en un insumo. Ordenada por fecha de registro, tiene 43 rupturas en 24 insumos. | Consultas agregadas de solo lectura (sección 3.4). | Alta (integridad de inventario) | Investigar las rupturas con el historial de operaciones. Añadir una columna de secuencia por insumo y validar la cadena en la transacción de escritura. |

**Contraste con documentación previa.** Se corrigieron tres afirmaciones de la versión anterior de este documento: que las fechas podían ser `DATETIME` o `TIMESTAMP` (todas son `DATETIME`); que todas las consultas estaban parametrizadas (la revisión no fue exhaustiva y hay fragmentos dinámicos); y que las migraciones se respaldaban antes de ejecutarse, afirmación que no se pudo verificar y se retira.

**Tablas de historial.** No hay divergencia: el historial de acceso y el de tickets tienen claves foráneas formales.

### 7.2 Riesgos de integridad y de auditoría

| Id | Riesgo | Efecto | Mitigación vigente | Propuesta |
|---|---|---|---|---|
| R1 | Borrado físico de empleado elimina su historial de accesos y sus votos. | Pérdida de evidencia de auditoría y de participación. | Baja lógica como práctica operativa. | Cambiar la regla de la referencia de historial a RESTRICT y decidir si los votos deben conservarse. |
| R2 | Borrado físico de empleado o de sucursal deja el kárdex sin responsable o sin ubicación. | Pérdida de atribución en movimientos. | Baja lógica del empleado; restricciones de referencia en otras tablas. | Conservar el responsable y la sucursal como texto de respaldo inmutable en el movimiento. |
| R3 | Borrado en cascada de historial de tickets, evidencias o renglones. | Pérdida de historia si se elimina el padre. | Ninguna ruta de la aplicación borra tickets ni solicitudes. | Cambiar a RESTRICT y prohibir el borrado físico en la capa de datos. |
| R4 | Regla NO ACTION en una referencia de catálogo. | Comportamiento implícito del motor. | Una sola referencia afectada. | Unificar con RESTRICT para que la política sea explícita. |
| R5 | Dependencia de la zona horaria de la conexión. | Desfase de fechas si la configuración cambia. | Zona fijada en la conexión de la aplicación. | Documentar la zona como parte del contrato del modelo. |
| R6 | Ajustes del kárdex sin verificación aritmética. | Un ajuste puede fijar un saldo arbitrario sin rastro de cálculo. | Revisión manual y trazabilidad del actor. | Corregir la restricción (D10). |
| R7 | Cadena de saldos sin secuencia explícita. | Un saldo puede quedar desalineado sin que la base lo detecte. | Las restricciones de aritmética por fila y la escritura en transacción. | Columna de secuencia por insumo y validación de continuidad (D11). |

### 7.3 Decisiones pendientes y deuda técnica

Las acciones siguientes requieren decisión de la organización o del equipo técnico. No se ejecutan sin confirmación.

1. **Datos personales en el archivo de datos iniciales (D7).** Decidir cómo retirar el dato del archivo y de su historial. La eliminación del historial reescribe commits publicados y requiere autorización expresa.
2. **Investigación de la cadena del kárdex (D11).** Revisar las rupturas con el historial de operaciones y determinar su causa antes de cualquier corrección de datos.
3. **Estatus del esquema propuesto (D6).** Conservar, actualizar o retirar el archivo de diseño destino.
4. **Entidad de comentarios de ticket (D4)** con autor y fecha.
5. **Retiro de atributos heredados del insumo (D3)** tras migrar todos los insumos con control por unidad.
6. **Decisión sobre jerarquía organizacional y puestos (D5 y sección 2.6).** Definir si el dominio requiere áreas, departamentos y puestos, y con qué historia.
7. **Unificación de acciones referenciales** según la política de conservación de auditoría (sección 3.2).
8. **Columna de secuencia por insumo** y validación de continuidad en la transacción de escritura.
9. **Estandarización de enteros** y revisión de índices con datos de uso reales.
10. **Auditoría uniforme** con columnas de creación y actualización en todas las tablas, o un modelo de auditoría separado e inmutable con sellado de tiempo.
11. **Normalización de etiquetas de artículo** si la búsqueda por término requiere precisión.
12. **Particionamiento o archivado** del kárdex y del historial de accesos, con criterios de retención definidos por la organización.
13. **Pruebas de integridad automatizadas** que verifiquen las restricciones y la continuidad del kárdex en cada cambio de esquema.

---

<p align="center">
  <sub>© Precision Truck Parts, Parts and Accessories, S.A. de C.V. (PTP by Refividrio). Software propietario, de uso institucional y de documentación académica o de ingeniería.</sub>
</p>

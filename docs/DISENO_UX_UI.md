# Diseño UX/UI de la aplicación

**Sistema:** PTP by Refividrio: HelpDesk y gestión de inventario TI.
**Titularidad:** software propietario de la organización. Uso institucional y documentación académica o de ingeniería.
**Naturaleza del documento:** contrasta el diseño de la capa de presentación declarado en la documentación interna con su implementación real en el código del cliente. No es una guía de estilo ni un estudio de usuarios.

**Método.** Lectura de los módulos de tokens, estilos globales, componentes compartidos, layouts, vistas de usuario y de administrador, monitor y pruebas del cliente. Búsqueda de patrones de uso (colores, tamaños, atributos de accesibilidad, clases de responsividad). Cálculo de contraste sobre valores hexadecimales con la fórmula de luminancia relativa de WCAG. Ejecución de la suite de pruebas del cliente: 11 archivos y 44 pruebas, todas superadas.

**Limitaciones.** No se hizo una revisión visual en navegador en esta etapa; los comportamientos de adaptación a distintos anchos se describen a partir del código. Los valores de contraste son cálculos teóricos y deben confirmarse con una herramienta de medición. Las variantes del modo oscuro no se calcularon.

**Severidad.** *Alta:* incumplimiento de un criterio de accesibilidad de nivel AA o riesgo para la operación. *Media:* inconsistencia que afecta el mantenimiento o la coherencia visual. *Baja:* diferencia de documentación o detalle local.

Los hallazgos se numeran U-1 a U-13 y se reúnen en el bloque 6.

---

## 1. Propósito y principios de diseño UX/UI

### 1.1 Propósito

La aplicación sirve a tres audiencias con necesidades distintas:

- **Usuario final.** Reporta incidencias, sigue su avance, solicita insumos y consulta manuales. Su uso es esporádico y no técnico.
- **Administrador y Soporte Técnico.** Atiende tickets, aprueba y entrega insumos, administra el inventario y el personal, y consulta indicadores. Su uso es intensivo y prolongado, con muchas tablas y filtros.
- **Monitor de operación.** Pantalla de pared o televisor que muestra el estado del servicio en tiempo casi real, sin interacción constante.

El diseño debe cumplir tres objetivos: que cada pantalla comunique su estado con claridad, que la densidad de información no dificulte la lectura en jornadas largas, y que el sistema responda de forma visible a cada acción.

### 1.2 Principios declarados y su aplicación

El módulo de sistema de diseño declara una estrategia cromática 60-30-10, jerarquía tipográfica por peso y tamaño, y un conjunto de heurísticas de Nielsen. La tabla siguiente contrasta cada principio con la implementación.

| Principio declarado | Aplicación verificada | Brecha identificada |
|---|---|---|
| **Claridad cognitiva** | Navegación con etiquetas en lenguaje de negocio por rol. Títulos de página en el encabezado. Estados de ticket con etiqueta textual, no solo con color. | Terminología no uniforme: un mismo concepto aparece como "Puesto" y como "Departamento" (U-11). |
| **Densidad informativa equilibrada** | Tablas paginadas con selector de tamaño de página y elipsis. Filtros con búsqueda diferida para no saturar la red. Indicadores con cifras destacadas. | Las tablas dependen de desplazamiento horizontal en pantallas pequeñas (U-7). |
| **Retroalimentación inmediata** | Avisos flotantes con duración según tipo. Banner de desconexión en el encabezado del administrador. Actualización en vivo por conexión persistente. Diálogo de cierre por inactividad con cuenta regresiva. | Los estados de carga no usan esqueletos; se apoyan en indicadores giratorios y texto (U-6). |
| **Consistencia visual** | Escala tipográfica única de siete tokens. Variables de color y de superficie en el archivo de estilos. Patrón de botones con la acción segura a la izquierda. | Uso extendido de valores de color literales fuera de los tokens (U-2). |
| **Prevención de errores** | Validación en el cliente con mensajes por campo en formularios de reporte y edición. Confirmación en acciones destructivas. Advertencia de cambios sin guardar en modales. | Dos implementaciones de modal coexisten y pueden comportarse de forma distinta (U-5). |
| **Estética minimalista** | Bordes finos y espaciado en lugar de sombras decorativas. Un solo color de acción. | Sin brecha relevante en esta revisión. |

Los principios son sólidos en intención. Su principal debilidad es que el sistema de tokens existe, pero no se aplica de forma sistemática (ver bloque 2).

---

## 2. Identidad corporativa, sistema de color y gestión de temas

### 2.1 Identidad visual de PTP by Refividrio

La marca maestra es un conjunto que combina un isotipo en forma de rombo negro con un monograma en naranja y blanco, el nombre comercial en tres niveles (*Precision*, *Truck Parts* y *Parts and Accessories*), y la leyenda *by Refividrio* con su subtítulo de partes de colisión y accesorios para tractocamión. Esta es la versión completa de la identidad.

La aplicación usa cinco archivos de imagen y un icono. Su uso, según el código, es el siguiente:

| Archivo | Versión | Uso verificado en la aplicación |
|---|---|---|
| Marca maestra (*PTP by Refividrio*) | Color, con leyenda de grupo | Presente en los recursos públicos. **No se referencia desde el código** (U-4). |
| `logo negro` | Monocromo negro | Encabezado de los paneles en modo claro (componente compartido) y del monitor en modo claro. |
| `logo blanco` | Monocromo blanco | Encabezado de los paneles en modo oscuro (componente compartido) y del monitor en modo oscuro. Pierde el acento naranja de la marca (U-4). |
| `logo` | Color | Pantalla de carga, pantalla de salida, pantalla de error, encabezado de los paneles de administrador y de usuario, y icono táctil de inicio. |
| `log` | Color, con nombre comercial | Tarjeta de inicio de sesión, encabezados de impresión, hojas de cálculo exportadas y barra de herramientas de impresión. |
| Icono de pestaña (`logo.ico`) | Icono | Icono de la pestaña del navegador. Se invalida mediante un parámetro de versión para forzar la recarga tras cambios. |

**Nombre del sistema.** La aplicación se presenta con el nombre *Precision HelpDesk* en el título de la página, en los textos alternativos de las imágenes, en la pantalla de inicio y en el documento exportado. Los documentos impresos usan *Precision Truck Parts*. El nombre *PTP by Refividrio* no aparece en la interfaz. Esta divergencia es una brecha de identidad (U-4): el usuario ve tres nombres distintos para el mismo producto.

**Color de la barra del navegador.** El documento base declara un color de tema fijo de tono naranja. Al cargar, el sistema lo sustituye por el color de fondo claro u oscuro según el tema activo. La declaración fija queda sin efecto en la práctica (U-3).

### 2.2 Paleta cromática

La paleta se define en dos lugares: el módulo de tokens de tema claro y oscuro, y el archivo de estilos globales. El módulo de sistema de diseño define una segunda serie de valores. Esta duplicidad explica varias de las inconsistencias de color.

| Rol | Valor principal | Valores alternativos encontrados | Observación |
|---|---|---|---|
| **Acción primaria (naranja)** | `#F47920` | `#F97316` en el módulo de sistema de diseño | Dos naranjas distintos para la misma función (U-3). |
| **Hover de acción primaria** | `#D4610A` | `#D97706` en el módulo de sistema de diseño | Dos tonos oscuros distintos (U-3). |
| **Superficies claras** | `#FFFFFF`, `#F8FAFC`, `#F1F5F9` | — | Escala coherente. |
| **Superficies oscuras** | `#0D1117`, `#161B22`, `#1C2230` | — | Escala coherente. |
| **Texto claro** | `#334155`, `#475569`, `#64748B` | — | Escala coherente. |
| **Texto oscuro** | `#E6EDF3`, `#AEB7C2`, `#8B949E` | — | Escala coherente. |
| **Barra lateral** | Declarada `#0F172A` (azul marino) | En código: `#000000` | La barra lateral real es negra; la documentación indica azul marino (U-3). |
| **Estado de proceso** | `#2563EB` (variable de estilos) | `#3B82F6` en componentes | Dos azules para el mismo estado. |
| **Peligro** | `#DC2626` | — | Único tono semántico con contraste suficiente sobre blanco. |
| **Advertencia** | `#D97706` | — | Ver contraste en 2.3. |
| **Éxito** | `#16A34A` | — | Ver contraste en 2.3. |

**Uso de colores literales.** En los módulos de vistas y componentes se encontraron 1179 valores hexadecimales literales distribuidos en 74 archivos de JavaScript y JSX, incluido el propio módulo de sistema de diseño. Los valores más frecuentes repiten los tokens existentes, pero también aparecen tonos que no están en la paleta (por ejemplo, para estados de inventario y de indicadores). El resultado es que cambiar un color de marca exige una búsqueda manual (U-2).

**Uso estricto del acento.** El sistema declara que el naranja se usa solo en la acción primaria, el elemento activo, el anillo de foco y los enlaces. En la práctica el naranja aparece también en el reloj del monitor, en indicadores de rendimiento y en la barra de estado de encabezados. Es un uso coherente con la identidad, pero amplía el acento más allá de la regla declarada.

### 2.3 Contraste de color

Los valores siguientes se calcularon con la fórmula de luminancia relativa de WCAG. El umbral AA para texto normal es 4,5:1; para texto grande (14 px en negrita o 18 px) es 3:1. Los botones primarios usan texto de 14 px en negrita (12 px más el ajuste de 2 px), que se considera texto normal.

| Combinación | Razón de contraste | Resultado AA para texto normal | Uso en la aplicación |
|---|---|---|---|
| Texto `#64748B` sobre blanco | 4,8:1 | Cumple | Texto secundario. |
| Texto `#DC2626` sobre blanco | 4,8:1 | Cumple | Errores y estados críticos. |
| Blanco sobre `#F47920` | 2,8:1 | **No cumple** | Texto de botones primarios (U-1). |
| Blanco sobre `#D4610A` | 3,8:1 | **No cumple** | Estado de hover de botones primarios (U-1). |
| Texto `#94A3B8` sobre blanco | 2,6:1 | **No cumple** | Marcadores de posición, metadatos y mensajes de lista vacía (U-1). |
| Texto `#16A34A` sobre blanco | 3,3:1 | **No cumple** | Etiquetas de estado de éxito en texto (U-1). |
| Texto `#D97706` sobre blanco | 3,2:1 | **No cumple** | Etiquetas de advertencia en texto (U-1). |
| Texto `#3B82F6` sobre blanco | 3,7:1 | **No cumple** | Etiquetas de estado de proceso en texto (U-1). |

**Conclusión.** Los colores de marca no cumplen el criterio de contraste AA cuando se usan como fondo de un texto pequeño con tipografía blanca, y varios colores semánticos fallan cuando se usan como texto sobre fondo claro. La solución no exige cambiar la identidad: basta con oscurecer los tonos usados para texto o con usar el tono de color como fondo y un texto oscuro encima. El modo oscuro no se evaluó en esta revisión.

### 2.4 Tipografía

- **Familia.** La familia declarada es Inter, con alternativas del sistema. La fuente se sirve desde un origen externo permitido por la política de contenido (ver el documento de seguridad y auditoría).
- **Escala única.** El módulo de tipografía define siete tamaños semánticos: etiqueta, secundario, cuerpo, énfasis, subtítulo, título y cifra destacada. Cada uno se expresa como un valor base más un ajuste de variable de estilos. La escala reemplazó dieciocho tamaños distintos, según la documentación del módulo.
- **Ausencia de tamaños literales.** En los estilos en línea no se encontraron tamaños de fuente expresados en píxeles fijos; el uso de la escala es consistente en ese aspecto.
- **Ajuste por accesibilidad.** La variable de ajuste de tamaño aumenta todos los textos en dos píxeles. El valor es el mismo en escritorio y en teléfono. La documentación del módulo indica que en teléfono el aumento es mayor, pero la regla no lo implementa (U-8).
- **Alineación numérica.** Las cifras de métricas, folios, contadores, tiempos y stock usan cifras de ancho fijo (`tabular-nums`). Esto evita que los números salten al actualizarse. Se aplica en el monitor, en el reloj, en la paginación, en las tablas de inventario y en los modales de entrada y salida.
- **Excepciones.** Las hojas de impresión usan sus propias escalas, como declara el módulo de tipografía.

### 2.5 Gestión de temas claro y oscuro

- **Proveedor.** Un proveedor de contexto mantiene el tema activo. Expone el indicador de modo oscuro, la función de cambio y el conjunto de tokens del tema. Los componentes consumen los tokens desde el contexto.
- **Persistencia.** La preferencia se guarda en el almacenamiento local del navegador.
- **Sincronización entre pestañas.** Un cambio en una pestaña se propaga a las demás mediante el evento de almacenamiento, sin recargar la página.
- **Aplicación al documento.** El tema se refleja en un atributo del elemento raíz. La hoja de estilos define las variantes oscuras de tarjetas, tablas, modales, insignias, barras de desplazamiento y paneles de solicitud.
- **Inicio de sesión.** La pantalla de inicio fuerza el tema claro, independientemente de la preferencia guardada.
- **Brecha.** Varias tarjetas de indicadores definen manualmente un par de colores claro y oscuro en lugar de usar los tokens del tema. Si se cambia la paleta, esos casos no cambian con ella (U-2).

---

## 3. Arquitectura de navegación y experiencia por rol

### 3.1 Estructura de rutas

La aplicación es una sola página con enrutamiento del lado del cliente. Las rutas se agrupan en cuatro familias:

- **Acceso.** Inicio de sesión, retorno del inicio federado y pantalla de cierre.
- **Panel de administrador.** Un único componente persistente para todas las subrutas, protegido por rol.
- **Panel de usuario.** Un único componente persistente para todas las subrutas, protegido por rol.
- **Vistas independientes.** El monitor de operación (solo administrador, fuera del panel) y ocho rutas de impresión (requieren sesión; la de indicadores requiere rol administrador).

Las rutas protegidas redirigen a la pantalla de acceso si el rol no coincide. La raíz redirige según el rol guardado, y cualquier ruta desconocida lleva a la pantalla de acceso.

### 3.2 Navegación por rol

**Administrador y Soporte Técnico** (ocho entradas en el menú lateral):

| Entrada | Ruta | Contenido |
|---|---|---|
| Dashboard | `/admin/dashboard` | Indicadores generales y tablero de tickets y solicitudes. |
| Historial de Incidencias | `/admin/historial` | Tabla filtrable de tickets. |
| Historial de Insumos | `/admin/insumos` | Tabla filtrable de solicitudes de insumos. |
| Inventario | `/admin/inventario` | Insumos, entradas y salidas. |
| Rendimiento Técnicos | `/admin/rendimiento` | Indicadores por técnico. |
| Personal | `/admin/personal` | Empleados, altas y accesos. |
| Manuales de Incidencias | `/admin/manuales` | Biblioteca de manuales y base de conocimiento. |
| Configuración | `/admin/configuracion` | Perfil propio. |

**Usuario final** (seis entradas en el menú lateral):

| Entrada | Ruta | Contenido |
|---|---|---|
| Dashboard | `/usuario/dashboard` | Resumen de sus reportes. |
| Nuevo Reporte | `/usuario/nuevo` | Formulario de incidencia. |
| Historial de Incidencias | `/usuario/historial` | Sus tickets, con estado y seguimiento. |
| Gestión de Insumos | `/usuario/solicitar` | Catálogo y carrito de solicitud. |
| Manuales de Incidencias | `/usuario/manuales` | Consulta de manuales. |
| Configuración | `/usuario/configuracion` | Perfil propio. |

El cliente distingue dos roles de acceso (administrador y usuario). La diferenciación fina para Soporte Técnico, según el departamento del empleado, se aplica en el servidor (ver el documento de seguridad y auditoría).

### 3.3 Recorrido del usuario final

```mermaid
flowchart TD
    A["Inicio de sesión"] --> B["Dashboard del usuario"]
    B --> C{"Qué necesita"}
    C -->|"Reportar incidencia"| D["Nuevo Reporte: formulario con validación por campo"]
    D --> E["Ticket creado con folio"]
    E --> F["Seguimiento: línea de avance de cuatro pasos"]
    C -->|"Solicitar insumos"| G["Gestión de Insumos: catálogo y carrito"]
    G --> H["Solicitud enviada"]
    H --> I["Seguimiento de la solicitud"]
    C -->|"Consultar manual"| J["Manuales: visor PDF con paginación y zoom"]
    C -->|"Historial"| K["Historial de incidencias: filtros y paginación"]
    K --> F
```

### 3.4 Recorrido del administrador y Soporte Técnico

```mermaid
flowchart TD
    A["Inicio de sesión"] --> B["Dashboard de administrador"]
    B --> C{"Tarea"}
    C -->|"Atender tickets"| D["Historial de incidencias: filtros por estatus, prioridad y técnico"]
    D --> E["Vista del ticket: cambio de estatus y técnico"]
    E --> F["Notificación al usuario"]
    C -->|"Aprobar insumos"| G["Historial de insumos: solicitudes pendientes"]
    G --> H["Aprobación o rechazo por ítem"]
    C -->|"Inventario"| I["Inventario: insumos, entradas y salidas"]
    I --> J["Entrada o salida con validación y motivo"]
    C -->|"Personal"| K["Personal: altas, cambios y accesos"]
    C -->|"Monitor"| L["Monitor de operación en vista propia"]
    B -.->|"Notificaciones en vivo"| M["Campana con contador y panel"]
```

### 3.5 Monitor de operación

El monitor es una vista independiente del panel, pensada para pantallas de pared. No tiene menú lateral ni encabezado de panel, y su carga es diferida. Contiene un encabezado con reloj y selector de intervalo de actualización (30 segundos por omisión), indicadores clave, estado de conexiones, recursos del servidor, telemetría, operación, bitácora de eventos y una lista de incidencias. Puede activarse la pantalla completa y filtrarse por nivel de evento. Permite descargar un archivo de diagnóstico con fecha y hora en el nombre.

---

## 4. Catálogo de patrones de interfaz y componentes clave

### 4.1 Formularios con validación

- **Validación en el cliente con retroalimentación por campo.** El formulario de nuevo reporte muestra mensajes de error asociados a los campos.
- **Modales de edición.** Las operaciones de inventario, de personal y de tickets usan modales con validación previa al envío. Los modales de entrada y de salida de insumos validan la cantidad antes de confirmar.
- **Confirmación destructiva.** Las acciones destructivas están previstas con un diálogo de confirmación (componente de confirmación del módulo de retroalimentación). El patrón declarado sitúa la acción segura a la izquierda y la confirmatoria a la derecha.
- **Estado de envío.** El botón de confirmación se deshabilita y muestra un indicador giratorio mientras se envía. Los indicadores giratorios aparecen en 21 archivos.
- **Modales con cambios sin guardar.** Según la documentación del módulo de retroalimentación, el modal puede advertir antes de cerrar con cambios pendientes y se cierra con la tecla de escape.

**Brecha (U-5).** Coexisten dos implementaciones de modal: una en el módulo de retroalimentación y otra en un componente propio. Ambas presentan el mismo contrato visual, pero no garantizan el mismo comportamiento de escape, de foco ni de advertencia.

### 4.2 Tablas paginadas y filtrables

- **Paginación.** El componente de paginación muestra el número de registros, permite cambiar el tamaño de página y calcula la lista de páginas con elipsis. Usa cifras de ancho fijo.
- **Filtros.** La barra de filtros combina búsqueda libre, listas desplegables, campos de fecha y campos de texto con sugerencias del catálogo. La búsqueda libre espera entre 300 y 400 milisegundos tras el último carácter antes de consultar, para no saturar el servidor.
- **Desplazamiento.** Las tablas anchas se envuelven en un contenedor con desplazamiento horizontal. En seis archivos revisados se usa este recurso.
- **Tarjetas en pantallas pequeñas.** El sistema de estilos define una conversión de tablas a tarjetas en pantallas pequeñas, con etiquetas tomadas de atributos de datos por celda. **Ningún componente de la aplicación usa esa regla**, de modo que la conversión no se aplica (U-7).

### 4.3 Línea de avance de tickets

El seguimiento del ticket se presenta como una línea vertical de cuatro pasos: recibido, técnico asignado, en proceso y resuelto. Cada paso muestra su descripción y, cuando corresponde, la fecha, la hora, el técnico y el tiempo total de resolución. Los estados *No resuelto* y *Cancelado* alteran el paso final: el resultado se presenta en rojo o en gris, nunca como resuelto. Un caso sin técnico asignado muestra un texto explícito de espera.

La lógica de la línea de avance tiene cuatro pruebas automatizadas que cubren el caso sin técnico, el estado no resuelto, el estado cancelado y la diferencia de texto entre el administrador y el usuario.

**Duplicación (U-10).** La vista del ticket del usuario define su propia tabla de colores y etiquetas por estado, en lugar de reutilizar la línea de avance o el módulo de tokens de estado.

### 4.4 Visores de manuales y evidencias

- **Visor de PDF.** Renderiza las páginas en un lienzo, con navegación anterior y siguiente, zoom, rotación y apertura en la página de una coincidencia de búsqueda. El visor se usa en los manuales del administrador y del usuario, y en la base de conocimiento.
- **Carga diferida del motor PDF.** El motor de lectura se empaqueta en un fragmento propio, que solo se descarga cuando se abre un manual.
- **Portadas y miniaturas.** Las portadas de los manuales se generan a partir del PDF mediante un hook dedicado. Las fotografías de insumos usan una miniatura y, si la miniatura falla, la imagen completa se carga una sola vez como respaldo (cubierto por pruebas).
- **Evidencias de tickets.** Se presentan según su tipo, con la protección de acceso descrita en el documento de seguridad y auditoría.

### 4.5 Notificaciones en vivo y avisos

- **Conexión persistente.** Un hook de conexión mantiene la comunicación en tiempo real. Las notificaciones de tickets y de solicitudes llegan por ese canal.
- **Campana.** El icono muestra un contador de notificaciones no leídas. Al abrirla despliega un panel con el historial de la sesión. Cada entrada tiene icono, título, descripción, hora y una acción directa. Un botón silencia o reactiva el sonido, y la preferencia se guarda localmente.
- **Avisos flotantes.** Según el patrón declarado en el sistema de diseño, la duración depende del tipo: los de éxito se retiran a los cuatro segundos y medio, los de advertencia a los seis segundos, y los de error permanecen hasta que el usuario los cierra. En teléfono los avisos se colocan en la parte inferior, a todo el ancho, y solo se muestran los tres más recientes. El módulo de retroalimentación declara un límite de ocho avisos en cola.
- **Banner de desconexión.** Cuando el panel de administrador no puede comunicarse con el servidor, muestra una franja roja en el encabezado con el aviso de que los datos pueden estar desactualizados.

**Brecha (U-2).** Los colores de los tipos de notificación están fijados en el componente y no se derivan de los tokens (ver U-2).

### 4.6 Monitor HelpDesk

El monitor se compone de nueve bloques visuales independientes, con sus propios componentes: cabecera, indicadores clave, conexiones, recursos, telemetría, operación, bitácora, incidencias y primitivos de presentación compartidos. Los datos llegan de tres consultas en paralelo; si una falla, las demás siguen mostrándose. Un intervalo de actualización y la conexión en vivo mantienen las cifras al día. Las cifras de estado usan color según umbral (por ejemplo, la latencia y los indicadores de alerta).

### 4.7 Exportaciones e impresión

- **Exportación a hoja de cálculo.** El inventario se exporta con el logotipo en el encabezado, un pie de página con el nombre del sistema y paginación, y metadatos de autoría con el nombre del sistema.
- **Impresión.** Hay ocho rutas de impresión de tickets, solicitudes, reportes, inventario, historial, entradas, salidas e indicadores. Todas comparten una hoja de estilos común para impresión y usan un encabezado con logotipo y un pie de página. Las hojas de impresión son la excepción de escala tipográfica declarada en el módulo de tipografía.

---

## 5. Ingeniería responsiva, rendimiento percibido y accesibilidad

### 5.1 Estrategia mobile-first y puntos de quiebre

La documentación del sistema de diseño declara cinco niveles de quiebre: base (menos de 640 px), pequeño (640 px), mediano (768 px), grande (1024 px) y extra grande (1280 px). El código usa los quiebres pequeño, mediano y grande de la convención de utilidades de estilo, y reglas propias de pantallas pequeñas por debajo de 640 y de 1024 píxeles.

| Quiebre | Comportamiento implementado |
|---|---|
| Menos de 640 px | Una columna. Encabezado compacto de 52 píxeles. Se oculta el texto de los botones secundarios del encabezado y la marca de tiempo. Avisos a todo el ancho en la parte inferior. Clases previstas para dos columnas en indicadores y para margen inferior seguro en dispositivos con barra de gestos. |
| 640 a 1023 px | Menú lateral en forma de cajón deslizable, con superposición oscura. |
| 1024 px o más | Menú lateral fijo de ancho fluido, entre 200 y 250 píxeles, siempre visible. El botón de cajón se oculta. |

**Brecha (U-8).** La documentación del sistema describe un menú lateral reducido a iconos a partir de 768 píxeles. La implementación no tiene ese estado: por debajo de 1024 píxeles el menú pasa a cajón.

### 5.2 Tablas densas en pantallas pequeñas

La estrategia efectiva es el desplazamiento horizontal del contenedor de la tabla: el contenido conserva su estructura y el usuario desliza para ver las columnas restantes. La alternativa de tarjetas está definida en la hoja de estilos, pero no se usa (U-7). En pantallas pequeñas, las tablas con muchas columnas, como las de incidencias, de insumos y de personal, requieren desplazamiento para leer el registro completo.

### 5.3 Estados de carga, vacíos y de error

- **Carga de vistas.** Las vistas del panel se cargan de forma diferida, con un texto de espera como respaldo mientras se descargan.
- **Carga de datos.** Los botones muestran un indicador giratorio. Las listas y tablas no usan esqueletos. El módulo de sistema de diseño declara un componente de tabla con esqueleto, pero el archivo no existe en el repositorio, y la clase de esqueleto está definida en la hoja de estilos sin uso en los componentes (U-6).
- **Estados vacíos.** Los mensajes de carga y de lista vacía aparecen en 37 archivos. No se revisó la redacción de cada uno de forma individual.
- **Errores.** Un límite de error captura fallas de renderizado y muestra el logotipo, un mensaje genérico y una acción para recargar. Los errores de formulario aparecen bajo el campo. Los mensajes de error del servidor se traducen y se filtran, según la cobertura de las pruebas de mensajes de error.

### 5.4 Cierre automático por inactividad

Este mecanismo protege las computadoras compartidas. Su comportamiento:

- **Plazo.** Treinta minutos sin actividad para usuarios y ocho horas para administradores, que suelen dejar el panel abierto durante la jornada.
- **Actividad.** Movimiento y clic del ratón, teclas, toque, desplazamiento y rueda. La última actividad se comparte entre pestañas.
- **Aviso.** En el último minuto aparece un diálogo de tipo alerta con el texto "¿Sigues ahí?", una cuenta regresiva y el botón "Seguir trabajando", con foco inicial sobre el botón.
- **Cierre.** Al vencer el plazo se cierra la sesión, se registra el motivo y se devuelve a la pantalla de acceso.
- **Verificación.** Ocho pruebas automatizadas cubren los plazos por rol, el aviso, el reinicio con actividad, el botón de seguir y la limpieza de la sesión vencida al abrir la aplicación.

**Brecha (U-9).** El diálogo de aviso usa colores y tamaños fijados en línea, no los tokens del tema. En modo oscuro conserva fondo blanco.

### 5.5 Rendimiento percibido

- **División por vistas.** Las vistas del panel de administrador (nueve), las del panel de usuario (seis), las ocho de impresión y el monitor se cargan de forma diferida.- **Fragmentos de biblioteca.** El empaquetador separa cuatro grupos: el núcleo de la interfaz, los iconos, el motor PDF y la conexión en vivo. Se fijó un umbral de advertencia de 600 KB por fragmento.
- **Medición de referencia.** El comentario de la vista de administrador indica que, antes de dividir el código, el archivo inicial pesaba 1,6 MB. Esta cifra es documental; no se midió en esta revisión.
- **Recuperación ante versiones nuevas.** Si una vista falla al cargarse porque el sistema se actualizó, la aplicación se recarga una sola vez. Una marca de sesión evita que el ciclo se repita.
- **Caché.** La aplicación no tiene service worker ni manifiesto de aplicación web. El aprovechamiento de caché depende de la caché HTTP del navegador y de los nombres versionados que genera el empaquetador. La aplicación no ofrece funcionamiento sin conexión.
- **Búsqueda diferida.** Los filtros de texto esperan antes de consultar el servidor, como se describe en 4.2.
- **Paginación.** Las tablas paginadas limitan el volumen de datos mostrado por pantalla.

### 5.6 Accesibilidad

**Prácticas verificadas:**

- **Foco visible.** Una regla global aplica un contorno de foco a botones, enlaces, campos y elementos con foco por teclado, usando el color de marca.
- **Semántica de diálogo.** El diálogo de inactividad usa el rol de alerta, con su foco inicial.
- **Atributos de accesibilidad.** Aparecen 183 usos de atributos de rol y de etiqueta en 44 archivos. Cubren, entre otros, botones, diálogos, paneles y notificaciones.
- **Escala de texto.** Los tamaños dependen de una variable común, lo que facilita ajustes globales. Los tamaños en píxeles no siguen automáticamente la preferencia de tamaño de texto del navegador; esto no se verificó con el zoom.
- **Tamaño de texto y espaciado.** La escala y el espaciado en cuadrícula de cuatro píxeles facilitan la lectura.

**Brechas:**

- **Contraste.** Varias combinaciones no cumplen AA, como se documenta en 2.3 (U-1).
- **Movimiento reducido.** La aplicación solo respeta la preferencia de movimiento reducido en un componente, el tablero de tickets. Las demás animaciones (pantalla de carga, avisos e indicadores giratorios) no se desactivan con esa preferencia (U-12).
- **Área táctil.** El sistema de estilos define una variable de 44 píxeles para el área mínima de toque, pero solo se usa en dos archivos. Los botones de icono del encabezado miden 36 píxeles (U-12).
- **Modal duplicado.** Las dos implementaciones de modal pueden diferir en foco y en escape (U-5).
- **Pruebas de accesibilidad.** No hay pruebas automatizadas de accesibilidad en el repositorio (U-13).

---

## 6. Validación de calidad UX/UI

### 6.1 Cómo se verifica la calidad hoy

**Suite de pruebas del cliente.** Se ejecutó en esta revisión con el resultado siguiente: 11 archivos de prueba, 44 pruebas, todas superadas. Las áreas cubiertas son:

| Área | Pruebas | Qué verifica |
|---|---|---|
| Línea de avance de tickets | 4 | Estados sin técnico, no resuelto, cancelado y diferencia de texto por rol. |
| Componentes separados (personal, carrito, editor de reportes) | 4 | Renderizado de tablas, cambios de cantidad y adición al carrito. |
| Estadísticas de solicitudes | 3 | Cálculo de cifras con métricas del servidor y sin ellas. |
| Formato de texto (markdown) | 9 | Títulos, listas, enlaces seguros y búsqueda con texto normalizado. |
| Mensajes de error | 4 | Uso de mensajes entendibles, traducción de códigos y ausencia de detalles técnicos. |
| Cierre por inactividad | 8 | Plazos por rol, aviso, reinicio y limpieza de sesión. |
| Fechas | 5 | Fechas sin desfase de zona horaria y formatos de servidor. |
| Miniaturas, portadas, series y frecuencia | 7 | Rutas de miniaturas, respaldo de imagen, portadas y cálculos de frecuencia. |

**Lo que no se verifica automáticamente.** La suite no cubre el tema claro y oscuro, las protecciones de rutas, el comportamiento de los modales, el monitor, el visor de PDF, la adaptación a distintos anchos, el contraste ni la accesibilidad con herramientas automáticas. No hay pruebas de extremo a extremo en el repositorio ni comparaciones visuales de regresión. Las pruebas unitarias y de componentes demuestran la lógica de presentación, no el aspecto final en el navegador.

**Verificación visual.** La validación visual de cada pantalla depende de la revisión manual del equipo. No se encontró en el repositorio una lista de verificación visual por pantalla.

### 6.2 Recomendaciones de validación

1. Incorporar pruebas de accesibilidad automatizadas sobre las vistas principales, con reglas de contraste y de nombres accesibles.
2. Crear un conjunto de pruebas de extremo a extremo para los recorridos de las figuras 3.3 y 3.4, en al menos un ancho de teléfono y uno de escritorio.
3. Registrar una lista de verificación visual por pantalla con anchos, tema y estados (carga, vacío, error).
4. Añadir una prueba que falle si aparecen valores de color literales fuera de la paleta de tokens en los componentes.

### 6.3 Hallazgos y priorización

| Id | Severidad | Hallazgo | Referencia |
|---|---|---|---|
| U-1 | Alta | Combinaciones de color que no cumplen contraste AA en botones primarios, estados y marcadores de posición. | 2.3 |
| U-2 | Media | Uso extendido de 1179 colores literales en 74 archivos, fuera de los tokens. Los cambios de paleta no se propagan. | 2.2, 2.5 |
| U-3 | Media | Varios valores para el naranja corporativo y su variante oscura; barra lateral declarada en azul marino y real en negro; color de barra del navegador fijo que se reemplaza en ejecución. | 2.1, 2.2 |
| U-4 | Media | La marca maestra no se usa en la aplicación; la interfaz usa tres nombres distintos; el logotipo monocromo blanco del modo oscuro pierde el acento naranja. | 2.1 |
| U-5 | Media | Dos implementaciones de modal con comportamientos potencialmente distintos; menú lateral duplicado en los dos paneles. | 4.1 |
| U-6 | Media | El sistema declara un componente de esqueleto que no existe; la clase de esqueleto no se usa; el estado de carga depende de indicadores giratorios. | 5.3 |
| U-7 | Media | La conversión de tablas a tarjetas en pantallas pequeñas está definida y no se aplica. Las tablas anchas dependen del desplazamiento horizontal. | 4.2, 5.2 |
| U-8 | Baja | El menú lateral reducido a iconos a 768 píxeles no está implementado. El aumento de texto en teléfono es igual al de escritorio, contrario a lo declarado. | 2.4, 5.1 |
| U-9 | Baja | El diálogo de inactividad usa colores y tamaños en línea, no tokens; no se adapta al modo oscuro. | 5.4 |
| U-10 | Baja | El tipo de estado de ticket "Cancelado" no está en el módulo de tokens de estado; la función de estados no tiene usos y la vista del ticket duplica las etiquetas. | 4.3 |
| U-11 | Baja | "Puesto" se usa como etiqueta del departamento en filtros y en avisos, con términos distintos en otras pantallas. | 1.2 |
| U-12 | Baja | Movimiento reducido solo en un componente; área táctil mínima aplicada en dos archivos. | 5.6 |
| U-13 | Baja | Ausencia de pruebas automatizadas de accesibilidad, de extremo a extremo y de regresión visual. | 6.1 |

**Prioridad recomendada.** Primero U-1, porque afecta a la accesibilidad de la acción principal y es corregible sin cambiar la identidad. Después U-2 y U-3, que consolidan la paleta y permiten corregir U-1 de forma duradera. U-4 y U-5 completan la coherencia de marca y de componentes. Los hallazgos de severidad baja pueden tratarse como deuda técnica.

---

<p align="center">
  <sub>© Precision Truck Parts, Parts and Accessories, S.A. de C.V. (PTP by Refividrio). Software propietario, de uso institucional y de documentación académica o de ingeniería.</sub>
</p>

# Arquitectura y requisitos del sistema

Este documento describe el problema que resuelve el sistema, sus roles, sus requisitos, su canal en tiempo real, sus tareas programadas y su arquitectura. Describe el sistema tal como está implementado. Cuando una formulación previa o una intención de diseño no coincide con el comportamiento real, se indica en la sección 3.3.

---

## 1. Problema operativo y alcance

### 1.1 Contexto operativo

La división de soporte TI y gestión de activos atiende incidencias de los empleados de varias sucursales y administra el consumo de insumos. Antes de este sistema, esa operación se coordinaba por canales informales: mensajes directos, llamadas, hojas de cálculo y la memoria de las personas. Esos canales presentan tres carencias:

- **Falta de trazabilidad.** Una incidencia reportada por un canal informal no tiene folio, no deja constancia de quién la atiende ni de su historial de estatus.
- **Ausencia de métricas.** No es posible medir el tiempo de atención, el cumplimiento de los plazos ni la carga por técnico.
- **Inventario sin control.** Las salidas de insumos no se registran con responsable y cantidad exacta, por lo que los faltantes no se explican y los reabastecimientos son reactivos.

El sistema centraliza la gestión de la carga de trabajo, el consumo de insumos y el conocimiento operativo en una aplicación web con control de acceso por rol, notificaciones en tiempo real y registro histórico de cada operación.

### 1.2 Alcance del sistema

| Módulo | Capacidades | Límites actuales |
|---|---|---|
| Gestión de carga de trabajo | Folios por ticket, asignación de técnico, seguimiento de estatus, plazos de atención con avisos, calificación de la atención por el empleado. | El plazo de 48 horas genera un aviso, no un cierre. No hay asignación automática por carga ni por especialidad. |
| ITAM e insumos | Solicitudes de insumos con aprobación por ítem y ruta de entrega, inventario con entradas, salidas, ajustes y anulaciones, kárdex con stock anterior y nuevo, alertas de stock crítico. | Gestiona insumos y consumibles. No existe registro de activos fijos ni de equipos individuales. |
| Repositorio de conocimiento | Manuales de incidencias en PDF, artículos de conocimiento con búsqueda, votos de utilidad, evidencias fotográficas por ticket. | Los manuales se consultan en pantalla; no existe control de versiones de los artículos. |
| Panel de métricas y reportes | Métricas de tickets y de solicitudes, indicadores, rendimiento por técnico, monitor del sistema, reportes por rango de fechas exportables a Excel y vistas de impresión. | Los reportes se generan en el cliente; no hay programación de envíos. |

### 1.3 Limitaciones actuales del alcance

- No se gestionan activos fijos, equipos individuales ni su ciclo de vida. El módulo de inventario cubre únicamente insumos y consumibles.
- No hay integración con sistemas contables, de compras ni de nómina.
- No hay chat en vivo entre el empleado y el técnico. La comunicación ocurre dentro de comentarios y observaciones del ticket.
- La interfaz es web y responsiva. No existen aplicaciones nativas.
- El sistema opera como instancia única con base de datos relacional (véase la sección 4.4).

---

## 2. Roles y matriz de accesos

### 2.1 Roles base

El sistema define dos roles base que determinan la aplicación que ve cada usuario y las rutas del servidor a las que puede acceder:

| Rol base | Asignación | Descripción |
|---|---|---|
| Administrador | Rol de administrador en la base de datos | Acceso completo a la gestión operativa, métricas, reportes, inventario y personal. |
| Usuario | Cualquier otro rol de empleado | Crea y consulta sus propios tickets y solicitudes, y gestiona su perfil. |

El servidor deriva el rol base del identificador de rol del empleado. El token de sesión contiene el identificador del empleado, el identificador de rol y la versión del token; no contiene el departamento.

### 2.2 Materialización del rol técnico

El rol técnico no es un rol base. Se materializa de dos formas distintas:

1. **Asignación de técnico en un ticket.** Cuando un ticket pasa a En proceso, puede registrarse el técnico que lo atiende. Es un dato de seguimiento que aparece en la línea de tiempo y en las notificaciones. **No concede permisos**: ninguna ruta ni middleware de autorización consulta esa asignación.
2. **Pertenencia al departamento de Soporte Técnico.** Un usuario con rol base Usuario que pertenece a ese departamento recibe capacidades adicionales en las solicitudes de insumos. El servidor consulta la pertenencia en la base de datos en cada petición que la requiere, mediante el nombre del departamento. Si la consulta falla o no encuentra coincidencia, la petición se deniega (diseño restrictivo por defecto).

### 2.3 Matriz completa de capacidades

Leyenda: **Sí** = permitido; **Propio** = solo sobre recursos del mismo empleado; **No** = denegado.

| Capacidad | Empleado | Técnico | Administrador |
|---|:---:|:---:|:---:|
| Iniciar y cerrar sesión; recuperar contraseña | Sí | Sí | Sí |
| Editar el propio perfil | Propio | Propio | Sí |
| Consultar el historial de accesos | Propio | Propio | Sí (todos) |
| Crear ticket de soporte | Sí | Sí | Sí |
| Consultar un ticket por folio o identificador | Propio | Propio | Sí |
| Listar todos los tickets | No | No | Sí |
| Editar título, descripción, prioridad o categoría de un ticket | Propio, solo si está En proceso | Propio, solo si está En proceso | No |
| Cancelar un ticket | Propio, solo si está En proceso | Propio, solo si está En proceso | No |
| Cambiar el estatus de un ticket | No | No | Sí |
| Consultar o gestionar evidencias fotográficas de un ticket | Propio | Propio | Sí |
| Consultar el historial de un ticket | Propio | Propio | Sí |
| Calificar la atención recibida | Propio | Propio | No |
| Crear solicitud de insumos | Sí | Sí | Sí |
| Consultar una solicitud de insumos | Propia | Propia | Sí |
| Ver y registrar la ruta de entrega y la observación de una solicitud | No | Sí | Sí |
| Aprobar ítems, cambiar el estatus de una solicitud | No | No | Sí |
| Consultar inventario sin lista de stock | Sí | Sí | Sí |
| Consultar lista de stock y kárdex | No | No | Sí |
| Registrar entradas, salidas, ajustes y anulaciones | No | No | Sí |
| Consultar manuales | Sí | Sí | Sí |
| Crear, editar o eliminar manuales | No | No | Sí |
| Consultar la base de conocimiento y votar artículos | Sí | Sí | Sí |
| Crear, editar o eliminar artículos de conocimiento | No | No | Sí |
| Consultar categorías | Sí | Sí | Sí |
| Gestionar personal, departamentos, sucursales y roles | No | No | Sí |
| Métricas, indicadores, rendimiento técnico, reportes | No | No | Sí |
| Monitor del sistema | No | No | Sí |

Notas de la matriz:

- "Técnico" describe a un usuario con rol base Usuario que pertenece al departamento de Soporte Técnico. Sus capacidades adicionales se limitan a la ruta de entrega y a la observación de solicitudes.
- Las capacidades del técnico sobre tickets son las mismas que las del empleado. La asignación a un ticket no modifica esa matriz.

### 2.4 Guardas de autorización en el backend

La autorización se aplica en el servidor, antes de cualquier lógica de negocio. La interfaz no sustituye esa verificación.

| Guarda | Verifica | Uso |
|---|---|---|
| Autenticación | Token válido, no expirado, con versión vigente frente a la base de datos | Todas las rutas privadas |
| Propietario o administrador | El recurso pertenece al empleado que la solicita, o el solicitante es administrador | Consultas de tickets, solicitudes, perfiles e historiales |
| Administrador | Rol base Administrador | Gestión operativa, métricas, reportes, personal, inventario |
| Soporte Técnico o administrador | Administrador, o pertenencia al departamento de Soporte Técnico consultada en la base de datos | Ruta de entrega y observación de solicitudes |
| Protección CSRF | Encabezado personalizado en métodos que modifican datos | Todas las mutaciones, con lista cerrada de excepciones de rutas públicas |
| Límite de tasa | Frecuencia de peticiones por tipo de operación | Inicio de sesión, recuperación, creación de tickets y de solicitudes |

Todas las guardas se comportan de forma restrictiva: si una comprobación falla por error, la petición se deniega.

### 2.5 Separación de vistas en la interfaz

La interfaz separa las vistas por rol base mediante dos árboles de rutas protegidas:

- **Árbol de administrador.** Solo accesible cuando el rol base es Administrador. Contiene el panel de gestión, el inventario, las métricas, el personal y el monitor del sistema.
- **Árbol de usuario.** Solo accesible con rol base Usuario. Contiene el panel del empleado, sus tickets, sus solicitudes, los manuales y la base de conocimiento.

Un usuario sin rol válido es redirigido a la pantalla de inicio de sesión. Las rutas de impresión verifican sesión y, en el caso de los indicadores, rol administrador.

Dentro del árbol de usuario, el panel de una solicitud muestra la ruta de entrega y el campo de observación solo a los usuarios del departamento de Soporte Técnico y a los administradores. Esa separación es de presentación: el servidor aplica la misma restricción de forma independiente.

Los tiempos de inactividad también se diferencian por rol base: los usuarios tienen un límite corto por ser equipos compartidos, y los administradores tienen un límite de una jornada.

---

## 3. Requisitos

### 3.1 Requisitos funcionales

| ID | Requisito | Implementación verificada | Estado y observaciones |
|---|---|---|---|
| RF-01 | Autenticación de usuarios | Inicio de sesión con correo y contraseña; token con vigencia de 12 horas. Acceso federado con un proveedor de identidad externo mediante autorización OIDC. | Implementado. |
| RF-02 | Cierre de sesión | Incrementa la versión del token del empleado, lo que invalida los tokens emitidos antes. | Implementado. |
| RF-03 | Recuperación de contraseña | Envío de un código por correo, verificación del código y restablecimiento. El código se guarda de forma temporal y con hash, nunca en claro. | Implementado. |
| RF-04 | Gestión del perfil del empleado | Actualización del perfil propio, o de cualquier perfil si el solicitante es administrador. La fotografía se sincroniza desde el proveedor de identidad y se sirve con sesión válida. | Parcial: el usuario no puede subir su propia fotografía. |
| RF-05 | Gestión de personal | Alta, consulta, modificación y baja de empleados. | Implementado. Solo administrador. |
| RF-06 | Creación de tickets de soporte | Alta de ticket con formulario multiparte, hasta 8 evidencias y límite de tasa. El folio se genera dentro de una transacción con formato PREFIJO-AAAAMM-NNNN. | Implementado. Véase la nota de folio en 3.3. |
| RF-07 | Consulta de tickets | Listado completo para administrador; consulta por empleado, por folio o por identificador. | Implementado. El empleado solo ve sus propios tickets. |
| RF-08 | Actualización de estatus de tickets | Cambio de estatus entre En proceso, Resuelto, No Resuelto y Cancelado. Al pasar a En proceso puede registrarse el técnico que atiende. | Implementado. La asignación no concede permisos (véase 2.2). |
| RF-09 | Edición de ticket por el usuario | Modificación de título, descripción, prioridad y categoría por el dueño del ticket. | Implementado. Solo mientras el ticket está En proceso. |
| RF-10 | Cancelación de ticket | Cancelación por el dueño del ticket. | Implementado. Solo el dueño y solo si está En proceso; en otro caso responde con conflicto. |
| RF-11 | Evidencias fotográficas | Carga, consulta y eliminación de imágenes asociadas al ticket, separadas en incidencia y solución. Validación del contenido real del archivo. | Implementado. |
| RF-12 | Calificación de la atención | Calificación de 1 a 5 por el dueño del ticket. | Implementado. La interfaz la ofrece cuando el ticket está Resuelto. |
| RF-13 | Cierre automático por vencimiento | No aplica. | Retirado. El cierre automático a las 48 horas se eliminó porque marcaba tickets como No Resuelto sin que nadie los revisara. Solo existe el aviso previo (RF-14 y sección 4.2). |
| RF-14 | Alerta de tickets sin atender | Tarea horaria que detecta tickets En proceso sin técnico asignado con más de 24 horas de antigüedad. | Implementado. Evento `ticket:sin_atender` a administradores, sin repetirlo para el mismo ticket. |
| RF-15 | Solicitudes de insumos | Alta de solicitud con folio propio y límite de tasa. | Implementado. |
| RF-16 | Gestión de solicitudes de insumos | Cambio de estatus, aprobación de ítems, registro de observación y de ruta de entrega. | Implementado. Estatus e ítems: administrador. Ruta y observación: técnico o administrador. |
| RF-17 | Gestión de inventario | Alta, edición y baja lógica de insumos; registro de entradas, salidas, ajustes y anulaciones; consulta de movimientos. | Implementado. Cada movimiento guarda el stock anterior y el nuevo; la base de datos verifica la aritmética. |
| RF-18 | Alertas de stock crítico | Tarea diaria que detecta insumos con stock igual o inferior al umbral y emite `insumo:stock_critico` a administradores. La consulta de insumos con stock bajo usa el mismo criterio. | Implementado. El umbral efectivo es la constante `STOCK_BAJO`, con valor 1. Véase 3.3. |
| RF-19 | Gestión de manuales de incidencias | Consulta de manuales en PDF; alta, reemplazo, portada, actualización y eliminación. | Implementado. Lectura para cualquier empleado autenticado; escritura solo para administrador. |
| RF-20 | Gestión de categorías | Listado de categorías con indicadores de uso en tickets, insumos y manuales. | Implementado. Los indicadores se calculan a partir de la tabla de ámbitos de categoría. |
| RF-21 | Notificaciones en tiempo real | Canal bidireccional con sala por empleado y sala de administradores. La sesión se verifica en el handshake. | Implementado. Catálogo de eventos en la sección 4.1. |
| RF-22 | Historial de accesos | Registro de inicios y cierres de sesión. Consulta global para administrador y consulta propia para el empleado. | Implementado. Las sesiones sin cierre durante más de 12 horas se cierran automáticamente. |
| RF-23 | Generación de reportes | Reportes de tickets y de solicitudes por rango de fechas, exportables a Excel y en vistas de impresión. | Implementado. No hay exportación CSV ni PDF generada por el servidor. |
| RF-24 | Métricas del panel de administración | Métricas de tickets y de solicitudes, indicadores y monitor del sistema. | Implementado. Las métricas de tickets se guardan en caché durante un periodo corto. |
| RF-25 | Rendimiento de técnicos | Indicadores de atención por técnico, incluido el tiempo medio de resolución (MTTR). | Implementado. Solo administrador. |

### 3.2 Requisitos no funcionales

| ID | Atributo | Requisito | Mecanismo verificado |
|---|---|---|---|
| RNF-01 | Seguridad | Las contraseñas se almacenan con un algoritmo de hash adaptativo de coste alto. | Hash bcrypt de coste 12. Las comparaciones de cuentas inexistentes se ejecutan para equiparar tiempos de respuesta. |
| RNF-02 | Seguridad | Los tokens de sesión caducan y son revocables. | Vigencia de 12 horas y versión del token contrastada con la base de datos. La caché de versiones dura 10 segundos. |
| RNF-03 | Seguridad | Las mutaciones HTTP están protegidas contra CSRF. | Encabezado personalizado obligatorio en métodos que modifican datos, con lista cerrada de excepciones. |
| RNF-04 | Seguridad | Las operaciones sensibles limitan la frecuencia de peticiones. | Límites específicos para inicio de sesión, recuperación, cierre de sesión, creación de tickets y de solicitudes. |
| RNF-05 | Seguridad | El servidor envía cabeceras de seguridad y acepta solo el origen de la aplicación. | Cabeceras de seguridad estándar y política CORS de origen único con credenciales. |
| RNF-06 | Integridad de entrada | Toda entrada se valida antes de llegar al controlador. | Esquemas de validación sobre el cuerpo y los parámetros de consulta. |
| RNF-07 | Seguridad de archivos | Los archivos cargados se validan por contenido, no por extensión. | Comprobación de firma binaria, límite de tamaño y de número de archivos por petición. |
| RNF-08 | Seguridad de archivos | El almacenamiento no puede leerse fuera de su carpeta ni exponer archivos sensibles. | Resolución segura de rutas, bloqueo de carpetas y extensiones sensibles, y fotografías solo con sesión válida. |
| RNF-09 | Seguridad de contenido | El contenido con formato enriquecido no ejecuta código. | Sanitización del contenido antes de renderizar Markdown o texto enriquecido. |
| RNF-10 | Control de acceso | Cada recurso se valida frente a su propietario o frente al rol. Ante un fallo, se deniega. | Guardas de propietario, administrador y departamento (sección 2.4). |
| RNF-11 | Consistencia | Las operaciones que generan folios o modifican stock son atómicas y no sufren condiciones de carrera. | Transacciones con bloqueo de fila en folios y movimientos de inventario. |
| RNF-12 | Integridad de datos | El modelo impone reglas de integridad en la base de datos, no solo en la aplicación. | Esquema con 22 tablas y una vista; 46 claves foráneas, 20 restricciones CHECK y 13 restricciones de unicidad, verificadas contra la base en ejecución. |
| RNF-13 | Trazabilidad | Toda operación relevante deja un rastro consultable. | Historial de tickets, historial de accesos, kárdex con stock anterior y nuevo, y registro de errores del servidor. |
| RNF-14 | Usabilidad (responsividad) | La interfaz se adapta a teléfonos, tabletas y escritorio. | Puntos de quiebre definidos en el sistema de diseño; aviso de orientación en teléfonos. |
| RNF-15 | Accesibilidad | Los controles táctiles y el texto son legibles en pantallas pequeñas. | Objetivos táctiles de 44 px en dispositivos de puntero grueso; escala tipográfica de siete niveles que crece en teléfonos. |
| RNF-16 | Calidad | El código se verifica automáticamente. | Pruebas del servidor y del cliente, análisis estático y compilación de producción. |
| RNF-17 | Mantenibilidad y coherencia | Cada cambio se valida en un entorno limpio y las fechas se interpretan de forma consistente. | Integración continua en cada envío a la rama principal y en cada solicitud de cambios, con base de datos de servicio. La zona horaria de la conexión es fija y tiene una prueba específica. |

### 3.3 Notas de conformidad

Estas aclaraciones corrigen formulaciones previas o comentarios del código que no coinciden con el comportamiento verificado.

| Tema | Comportamiento verificado | Nota |
|---|---|---|
| Técnico asignado | Ninguna ruta ni middleware concede permisos por asignación. | La asignación solo registra quién atiende. |
| Cierre por vencimiento | Retirado. | Ningún ticket cambia de estatus sin acción humana. La tarea programada de este cierre no existe. |
| Umbral de stock crítico | La constante `STOCK_BAJO` vale 1; el criterio incluye stock 0 y stock 1. | El comentario de la tarea de stock aún menciona 5 unidades. Debe corregirse para coincidir con la constante. |
| Departamentos de soporte | La guarda del servidor reconoce únicamente el departamento "Soporte Técnico". | El cliente también trata como soporte al departamento "Auxiliar de Soporte Técnico" en algunas vistas. El servidor no le concede capacidades de ruta y observación. Debe decidirse si es intencional. |
| Exportación de reportes | Excel en el cliente y vistas de impresión. | No existe exportación CSV ni generación de PDF en el servidor. |
| Cancelación de ticket | Solo el dueño, y solo en estado En proceso. | Un administrador no cancela tickets por esta ruta; cambia el estatus. |
| Autenticación en tiempo real | La sesión se verifica en el handshake de la conexión en tiempo real. | No se usa un token separado para el canal. |
| Fotografía de perfil | Se sincroniza desde el proveedor de identidad. | El usuario no puede subir una fotografía propia. |
| Formato del folio de ticket | La generación usa año y mes (AAAAMM). | El comentario de la función generadora menciona año, mes y día (AAAAMMDD). Debe corregirse el comentario. |

---

## 4. Tiempo real, tareas programadas y patrón cliente-servidor

### 4.1 Canal en tiempo real

El canal en tiempo real usa Socket.io sobre el mismo servidor que la API.

**Autenticación en el handshake.** El navegador abre la conexión con la sesión ya iniciada. El servidor verifica la sesión durante el handshake. Si la sesión no es válida, rechaza la conexión antes de asignar salas.

**Salas.** Con la sesión verificada, el servidor asigna el socket a dos salas posibles:

- Una sala personal por empleado, para las notificaciones dirigidas a esa persona.
- Una sala de administradores, solo si el rol base es Administrador.

Los eventos se emiten a una sala concreta. Ningún evento se emite a todos los clientes conectados.

```mermaid
sequenceDiagram
  participant N as Navegador
  participant S as Servidor de tiempo real
  participant V as Verificacion de sesion
  N->>S: Solicitud de conexion con la sesion iniciada
  S->>V: Verificar sesion durante el handshake
  alt Sesion valida
    V-->>S: Empleado identificado
    S->>S: Unir a la sala personal del empleado
    S->>S: Unir a la sala de administradores si aplica
    S-->>N: Conexion establecida
  else Sesion no valida
    V-->>S: Rechazo
    S-->>N: Conexion rechazada
  end
```

**Catálogo de eventos**

| Evento | Origen | Destinatario | Disparador |
|---|---|---|---|
| `ticket:nuevo` | Gestión de tickets | Administradores | Creación de ticket |
| `ticket:confirmado` | Gestión de tickets | Empleado | Confirmación del ticket |
| `ticket:actualizado` | Gestión de tickets | Empleado y administradores | Cambio de datos o de estatus |
| `ticket:en_atencion` | Gestión de tickets | Empleado y administradores | Asignación de técnico y paso a En proceso |
| `ticket:calificado` | Gestión de tickets | Administradores | Calificación de la atención |
| `ticket:sla_warning` | Tarea programada | Administradores | Ticket cercano a 48 horas |
| `ticket:sin_atender` | Tarea programada | Administradores | Ticket sin técnico tras 24 horas |
| `solicitud:nueva` | Gestión de solicitudes | Administradores | Alta de solicitud |
| `solicitud:actualizada` | Gestión de solicitudes | Empleado y administradores | Cambio de estatus o de ítems |
| `insumo:stock_critico` | Tarea programada y gestión de solicitudes | Administradores | Stock igual o inferior al umbral |
| `inventario:movimiento` | Gestión de inventario | Administradores | Entrada, salida, ajuste, anulación o cambio de insumo |

La interfaz muestra las notificaciones en una campana con contador. Algunas solo se activan cuando el ticket cumple una condición, como estar Resuelto para la calificación.

### 4.2 Tareas programadas

Las tareas se inician una vez al arrancar el servidor y reciben la instancia del canal en tiempo real para emitir alertas. Cada tarea se protege contra solapamiento: si una ejecución anterior sigue en curso, la nueva no arranca. Ninguna tarea impide el cierre del proceso.

| Tarea | Frecuencia | Qué hace | Salida |
|---|---|---|---|
| Alerta de plazo de 48 horas | Cada 30 minutos | Busca tickets En proceso con 2 790 minutos o más abiertos (46,5 horas, anticipando el plazo). | `ticket:sla_warning` a administradores, una vez por ticket. |
| Depuración de sesiones prolongadas | Cada hora | Cierra registros de acceso sin salida con más de 12 horas (cierres abruptos del navegador). | Actualiza el historial de accesos. |
| Alerta de stock crítico | Cada 24 horas | Reinicia el registro de alertas del día y detecta insumos con stock igual o inferior a `STOCK_BAJO`. | `insumo:stock_critico` a administradores. |
| Tickets sin atender | Cada hora | Busca tickets En proceso sin técnico con más de 24 horas de antigüedad. | `ticket:sin_atender` a administradores, sin repetir. |
| Cierre por vencimiento de 48 horas | No ejecutada | Retirada. El tratamiento de vencimiento se limita al aviso de la fila anterior. | Ninguna. Véase 3.3. |

Notas sobre las tareas:

- El registro de alertas ya enviadas se guarda en un archivo local del servidor, de modo que sobrevive a los reinicios. Es un estado de disco y no se comparte entre instancias.
- La tarea de plazo no cambia el estatus de ningún ticket. Solo avisa.

### 4.3 Patrón cliente-servidor desacoplado con arquitectura MVC

El sistema separa una aplicación de página única, que actúa como cliente, de una API REST por capas, que actúa como servidor. El cliente no accede a la base de datos ni al almacenamiento de archivos; toda operación pasa por la API.

```mermaid
flowchart LR
  subgraph Cliente
    VISTA["Vistas y componentes de la aplicacion"]
  end
  subgraph Servidor
    RUTAS["Rutas"]
    MW["Middlewares de seguridad y validacion"]
    CTRL["Controladores"]
    MODELO["Modelo: servicios y acceso a datos"]
    TIEMPO["Tiempo real"]
    TAREAS["Tareas programadas"]
  end
  BD[("Base de datos relacional")]
  ARCH[("Almacenamiento de archivos")]
  IDP["Proveedor de identidad y correo"]
  VISTA -- "Peticiones HTTP con datos JSON" --> RUTAS
  RUTAS --> MW --> CTRL --> MODELO
  MODELO --> BD
  MODELO --> ARCH
  MODELO --> IDP
  CTRL -. "emite eventos" .-> TIEMPO
  TAREAS --> MODELO
  TAREAS -. "emite alertas" .-> TIEMPO
  TIEMPO -. "eventos a salas" .-> VISTA
```

**Correspondencia con MVC**

| Componente MVC | Dónde vive | Responsabilidad |
|---|---|---|
| Modelo | Servicios del servidor y esquema de la base de datos | Reglas de negocio, transacciones, consultas y garantías de integridad. |
| Vista | Aplicación de página única | Presentación por rol, formularios con validación previa y notificaciones. No toma decisiones de autorización. |
| Controlador | Controladores del servidor | Lee la petición, invoca al modelo y construye la respuesta. Las rutas declaran la cadena de middlewares que precede al controlador. |

**Capas del servidor.** Cada petición atraviesa las mismas capas:

```mermaid
flowchart TB
  R["Rutas: contrato HTTP de cada recurso"] --> M["Middlewares: autenticacion, CSRF, limite de tasa y validacion"]
  M --> C["Controladores: traduccion de peticion y respuesta"]
  C --> S["Servicios: reglas de negocio y acceso a datos"]
  S --> D[("Base de datos")]
  S --> F[("Archivos")]
```

**Desacoplamiento.** La separación en capas permite cambiar la interfaz sin tocar las reglas de negocio, y cambiar la forma de almacenamiento sin tocar los controladores. El canal en tiempo real y las tareas programadas reutilizan los servicios del modelo, de modo que una alerta y una operación HTTP aplican las mismas reglas.

### 4.4 Limitaciones conocidas del diseño

- **Estado local.** Las alertas ya enviadas viven en un archivo local del servidor. La caché de versiones de token y las métricas en caché viven en memoria del proceso. Escalar a varias instancias exige mover ese estado a un almacén compartido.
- **Una sola zona horaria.** La conexión a la base de datos fija el desfase horario. Cambiar de zona exige revisar las consultas que usan tiempo y la depuración de sesiones.
- **Tiempo real no garantizado.** Si el navegador no está conectado cuando ocurre un evento, lo verá al consultar la lista correspondiente. No hay cola de entrega.

---

## Apéndice: fuentes de verificación

Los datos de este documento se contrastaron con el código del repositorio y con la estructura de la base de datos. Los documentos que lo complementan son:

- `docs/SEGURIDAD_Y_AUDITORIA.md`, para controles de seguridad y riesgos aceptados.
- `docs/MODELO_Y_BASE_DE_DATOS.md`, para normalización, diccionario de datos y hallazgos del modelo.

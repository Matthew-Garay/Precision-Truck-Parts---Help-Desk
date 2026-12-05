# Contrato de API y Especificación de Endpoints

Este documento describe el contrato HTTP de la API del sistema tal como está implementado en el servidor. Cubre las convenciones de intercambio, la autenticación y el control de acceso, el catálogo completo de endpoints por dominio, la limitación de frecuencia de peticiones y ejemplos representativos. Cuando el comportamiento real difiere de una convención general, la diferencia se indica en la sección 6.

Los ejemplos usan datos ficticios. Los identificadores, folios, nombres y tokens son simulados y no corresponden a registros reales.

Documentos relacionados: `docs/ARQUITECTURA_Y_REQUISITOS.md` describe los requisitos y la arquitectura; `docs/SEGURIDAD_Y_AUDITORIA.md` describe los controles de seguridad y los riesgos aceptados.

---

## 1. Convenciones generales y formatos de respuesta

### 1.1 Prefijo, codificación y tipos de contenido

| Aspecto | Convención |
|---|---|
| Prefijo base | Todas las rutas de negocio cuelgan de `/api`. |
| Codificación | UTF-8. Las respuestas JSON se sirven con `Content-Type: application/json; charset=utf-8`. |
| Cuerpo JSON | Tamaño máximo de 2 MB. |
| Formularios | `multipart/form-data` para cargas de archivos. Los nombres de campo se indican en cada endpoint. |
| Ruta no registrada | Respuesta JSON con código `404` y el cuerpo `{ "error": "Ruta no encontrada: MÉTODO /ruta" }`. Nunca responde HTML. |

### 1.2 Respuestas de consulta

Los endpoints de consulta usan una de tres formas, según el recurso:

| Forma | Cuándo se usa | Ejemplo de forma |
|---|---|---|
| Objeto | Recurso individual. | `{ "id_ticket": 412, "folio_ticket": "ST-202612-0031", "...": "..." }` |
| Arreglo | Catálogos y listados no paginados. | `[ { "id_categoria": 3, "nombre_categoria": "Red", "...": "..." } ]` |
| Sobre paginado | Listados paginados. | Ver abajo. |

**Sobre paginado.** Los listados paginados responden con cinco campos:

```json
{
  "data":  [ "...registros de la página..." ],
  "total": 137,
  "page":  2,
  "limit": 50,
  "pages": 3
}
```

- `page` es un entero mayor o igual a 1. El valor por defecto es 1.
- `limit` tiene un valor por defecto y un máximo que depende del endpoint. Por ejemplo, el listado de tickets usa 50 por defecto y hasta 2000; el historial de accesos usa 50 por defecto y hasta 200.
- `pages` se calcula como el cociente entero de `total` entre `limit`, redondeado hacia arriba.

Hay una excepción documentada en la sección 6: los movimientos de inventario devuelven `{ "rows": [...], "total": n }`.

### 1.3 Mutaciones exitosas

Las mutaciones devuelven `200` con `"ok": true` y, cuando corresponde, los datos del recurso afectado. La creación de un recurso devuelve `201`.

```json
{ "ok": true, "id_ticket": 412, "folio_ticket": "ST-202612-0031", "imagenes": 2 }
```

Algunas mutaciones devuelven solo `{ "ok": true }`. Se indica en el catálogo.

### 1.4 Errores

**Forma del error.** Todo error operativo responde con un objeto que contiene el campo `error` con un mensaje en español:

```json
{ "error": "No puedes cancelar el ticket de otro usuario" }
```

**Errores de validación.** Cuando un cuerpo o un parámetro de consulta no cumple el esquema de validación, la respuesta es `422` con el detalle por campo:

```json
{
  "error": "Datos inválidos",
  "errores": [
    { "campo": "titulo", "mensaje": "El título es requerido" }
  ]
}
```

Para parámetros de consulta el mensaje general es `Parámetros inválidos`, con la misma estructura de `errores`.

**Códigos de estado usados.**

| Código | Significado en este contrato |
|---|---|
| 200 | Operación exitosa. |
| 201 | Recurso creado. |
| 400 | Petición mal formada o datos incompletos fuera del esquema. |
| 401 | Sin sesión válida. Véase 2.2. |
| 403 | Sesión válida, pero sin permiso para la operación, o protección CSRF no satisfecha. |
| 404 | Recurso no encontrado. |
| 409 | Conflicto con el estado actual del recurso, por ejemplo, una solicitud ya cerrada o un ticket que ya no está En proceso. |
| 413 | Archivo que excede el tamaño permitido. |
| 422 | Datos que no cumplen el esquema de validación. |
| 429 | Límite de frecuencia alcanzado. Véase la sección 4. |
| 500 | Error interno. |

**Detalle técnico.** En el entorno de producción, los errores internos responden con un mensaje genérico. Los campos de diagnóstico técnico no se envían en producción. Fuera de producción, la respuesta puede incluir información adicional para depuración.

**Errores de carga de archivos.** Un archivo que excede el tamaño permitido responde `413`. Otros errores de carga responden `400`. El mensaje está en español y describe el problema sin revelar la configuración del almacenamiento.

---

## 2. Autenticación, control de acceso y reglas de seguridad

### 2.1 Transporte de la sesión

La sesión se transporta de dos formas. El servidor acepta cualquiera de las dos:

1. **Cookie de sesión.** Al iniciar sesión, el servidor emite una cookie `httpOnly` que contiene el token. El navegador la envía en cada petición. Es el mecanismo que usa la aplicación web.
2. **Cabecera de autorización.** `Authorization: Bearer <token>`. El servidor la acepta con prioridad sobre la cookie. La aplicación web no la utiliza; está disponible para clientes que no son navegadores.

La respuesta de inicio de sesión no incluye el token en el cuerpo. El token viaja únicamente en la cookie.

El token es un JWT firmado con vigencia de **12 horas**. Su contenido incluye el identificador del empleado, el identificador de rol y la versión de sesión (`token_version`). No incluye datos personales ni el departamento.

### 2.2 Vigencia, renovación, cierre y revocación

**Vigencia.** El token caduca a las 12 horas. Una petición con token caducado responde `401` con el mensaje `Token inválido o expirado`.

**Renovación.** `POST /api/auth/refresh-token` emite un token nuevo de 12 horas. Requiere una sesión vigente y que la cuenta siga activa. Si la cuenta está inactiva, responde `403`. Es una renovación controlada: no extiende una sesión caducada.

**Cierre de sesión.** `POST /api/auth/logout` registra la salida en el historial de accesos y borra la cookie. Si la petición trae un token válido del mismo empleado, incrementa `token_version` en la base de datos. Como cada token emitido antes lleva la versión anterior, queda invalidado en todos los dispositivos.

**Revocación.** La versión vigente se consulta en la base de datos y se guarda en caché durante **10 segundos**. Por eso, un token revocado deja de ser válido como máximo diez segundos después del cierre de sesión. Esta diferencia se documenta en la sección 6.

Si la petición de cierre no trae token válido, el servidor registra la salida y borra la cookie, pero no incrementa la versión. En ese caso, el token que siga en poder de otro cliente sigue vigente hasta caducar.

**Respuestas de sesión.**

| Situación | Código | Mensaje |
|---|---|---|
| Sin token. | 401 | `No autorizado` |
| Token con versión anterior a la vigente. | 401 | `Sesión cerrada. Inicia sesión de nuevo.` |
| Token inválido o caducado. | 401 | `Token inválido o expirado` |
| Cuenta inactiva. | 403 | `Usuario inactivo, contacta al administrador` |

**Credenciales.** El inicio de sesión responde `401` con un mensaje genérico cuando el correo o la contraseña no coinciden, sin indicar cuál de los dos es incorrecto. Al crear o cambiar una contraseña, esta debe cumplir la política de longitud mínima, mayúscula, número y carácter especial. El correo debe pertenecer al dominio corporativo permitido por la organización.

### 2.3 Protección contra mutaciones no autorizadas (CSRF)

Toda petición que modifica estado (`POST`, `PUT`, `PATCH` y `DELETE`) debe incluir la cabecera `x-requested-with` con cualquier valor no vacío. Los navegadores no envían esta cabecera en peticiones entre sitios sin un permiso previo de CORS, así que un sitio ajeno no puede disparar una mutación.

Si la cabecera falta, la respuesta es `403` con `{ "error": "Solicitud no permitida (CSRF)" }`.

Los métodos `GET`, `HEAD` y `OPTIONS` no requieren la cabecera.

**Flujos exentos.** Antes de iniciar sesión, o al cerrarla desde el navegador, algunas mutaciones no pueden enviar la cabecera. Quedan exentas las siguientes rutas, comparadas de forma exacta, sin importar el prefijo que llegue:

| Ruta exenta | Motivo |
|---|---|
| `/api/auth/login` | No existe sesión previa. |
| `/api/auth/logout` | El cierre de pestaña usa un envío que no puede incluir cabeceras. |
| `/api/auth/recuperar` | Flujo de recuperación sin sesión. |
| `/api/auth/verificar-codigo` | Flujo de recuperación sin sesión. |
| `/api/auth/reset-password` | Flujo de recuperación sin sesión. |

La comparación es por ruta exacta y no por sufijo, para impedir que una ruta con el mismo final quede exenta por error.

### 2.4 Niveles de autorización

Cada endpoint de la sección 3 declara uno de los siguientes niveles de acceso.

| Nivel | Significado | Quién lo aplica |
|---|---|---|
| Público | Sin sesión requerida. | Ninguno. Algunos tienen limitación de frecuencia. |
| Autenticado | Cualquier empleado con sesión válida. | Middleware de autenticación. |
| Propietario | Solo el empleado dueño del recurso. | Verificación en el controlador. |
| Propietario o administrador | El dueño del recurso o un administrador. | Middleware de propietario o verificación en el controlador. |
| Soporte o administrador | Administrador, o empleado del departamento de Soporte Técnico. | Middleware de soporte, que consulta la base en cada petición. Si la consulta falla, deniega. |
| Administrador | Solo el rol de administrador. | Middleware de administrador. |

El middleware de propietario compara el identificador del recurso con el del token. El administrador queda siempre permitido. Cuando un endpoint declara "propietario" sin middleware, la comprobación está en el controlador.

El control de acceso se aplica en el servidor. La interfaz oculta las opciones que no corresponden a cada rol, pero esa ocultación no sustituye la verificación.

### 2.5 Tipos de contenido por endpoint

| Tipo | Uso |
|---|---|
| `application/json` | Cuerpo de la mayoría de las mutaciones y de las consultas con parámetros. |
| `multipart/form-data` | Creación de tickets con evidencias, evidencias adicionales, manuales, fotografías de insumo e imágenes de conocimiento. |
| `image/jpeg` (cuerpo binario) | Portada de manual. Límite de 1 MB. |

Los campos multipart relevantes son:

| Endpoint | Campo de archivo | Límite |
|---|---|---|
| Crear ticket y agregar evidencias de ticket | `evidencias` (varios) | Hasta 8 archivos por petición. |
| Subir o reemplazar manual | `archivo` | Un archivo PDF. |
| Fotografía de insumo | `foto` | Un archivo de imagen. |
| Imagen para conocimiento | `imagen` | Un archivo de imagen. |

---

## 3. Catálogo completo de endpoints

Las rutas están agrupadas por dominio. La columna **Acceso** usa los niveles de la sección 2.4. Todas las rutas de la tabla son relativas a la raíz del servidor.

### 3.1 Autenticación y personal (`/api/auth`)

| Método | Ruta | Acceso | Función |
|---|---|---|---|
| POST | `/api/auth/login` | Público (con limitación) | Inicia sesión con correo corporativo y contraseña. Emite la cookie de sesión y devuelve los datos básicos del empleado. |
| POST | `/api/auth/recuperar` | Público (con limitación) | Inicia la recuperación de acceso y envía un código al correo registrado. |
| POST | `/api/auth/verificar-codigo` | Público (con limitación) | Verifica el código de recuperación. |
| POST | `/api/auth/reset-password` | Público (con limitación) | Restablece la contraseña tras verificar el código. |
| POST | `/api/auth/logout` | Público (exento de CSRF) | Cierra la sesión, registra la salida y, si hay token válido, invalida las sesiones previas. Requiere `id_acceso`. |
| POST | `/api/auth/refresh-token` | Autenticado (con limitación) | Emite un token nuevo de 12 horas para una cuenta activa. |
| GET | `/api/auth/zoho/login` | Público (con limitación) | Inicia el flujo de autorización OIDC con el proveedor de identidad. |
| GET | `/api/auth/zoho/callback` | Público | Recibe la respuesta del proveedor, valida el estado de la operación y emite la sesión. |
| PUT | `/api/auth/perfil/:id` | Propietario o administrador | Actualiza nombre, apellidos, correo corporativo o contraseña. |
| GET | `/api/auth/accesos/:id` | Propietario o administrador | Historial de accesos de un empleado, paginado. |
| GET | `/api/auth/departamentos` | Autenticado | Catálogo de departamentos. |
| GET | `/api/auth/sucursales` | Autenticado | Catálogo de sucursales. |
| GET | `/api/auth/direcciones` | Autenticado | Catálogo de direcciones. |
| GET | `/api/auth/roles` | Autenticado | Catálogo de roles. |
| GET | `/api/auth/empleados/:id` | Propietario o administrador | Datos de un empleado. |
| GET | `/api/auth/accesos` | Administrador | Historial de accesos de todos los empleados, paginado. |
| GET | `/api/auth/empleados` | Administrador | Listado de empleados. |
| POST | `/api/auth/empleados` | Administrador | Alta de empleado. |
| PUT | `/api/auth/empleados/:id` | Administrador | Modificación de datos, rol, departamento, sucursal, dirección o estatus de un empleado. |
| DELETE | `/api/auth/empleados/:id` | Administrador | Baja lógica de un empleado. No permite darse de baja a uno mismo ni dejar el sistema sin administrador activo. |

### 3.2 Categorías (`/api/categorias`)

| Método | Ruta | Acceso | Función |
|---|---|---|---|
| GET | `/api/categorias` | Autenticado | Catálogo de categorías con indicadores de uso por módulo: `en_tickets`, `en_insumos` y `en_manuales`. |

### 3.3 Tickets de soporte (`/api/tickets`)

| Método | Ruta | Acceso | Función |
|---|---|---|---|
| GET | `/api/tickets/metricas` | Administrador | Métricas del panel de tickets. |
| GET | `/api/tickets/monitor` | Administrador | Datos de seguimiento de tickets para el monitor. |
| GET | `/api/tickets/admins` | Administrador | Administradores disponibles para asignación. |
| GET | `/api/tickets/reporte` | Administrador | Tickets de un rango de fechas, para reportes. |
| GET | `/api/tickets/rendimiento` | Administrador | Indicadores de atención por técnico. |
| GET | `/api/tickets/indicadores` | Administrador | Indicadores mensuales. |
| GET | `/api/tickets` | Administrador | Listado paginado de tickets con filtros. |
| PATCH | `/api/tickets/:id_ticket` | Administrador | Cambia el estatus, los comentarios y el responsable de la resolución. |
| GET | `/api/tickets/folio/:folio` | Propietario o administrador | Detalle de un ticket por folio, con sus evidencias. |
| GET | `/api/tickets/empleado/:id_empleado` | Propietario o administrador | Tickets de un empleado, paginados. |
| GET | `/api/tickets/empleado/:id_empleado/resumen` | Propietario o administrador | Resumen de los tickets de un empleado. |
| POST | `/api/tickets` | Autenticado (con limitación) | Crea un ticket. Acepta hasta 8 evidencias en `multipart/form-data`. Devuelve el folio asignado. |
| GET | `/api/tickets/:id_ticket/imagenes` | Propietario o administrador | Evidencias del ticket, de incidencia y de solución. |
| GET | `/api/tickets/:id_ticket/historial` | Propietario o administrador | Historial de cambios de los campos del ticket. |
| POST | `/api/tickets/:id_ticket/imagenes` | Propietario o administrador | Agrega evidencias al ticket. La evidencia de solución solo la registra un administrador. |
| DELETE | `/api/tickets/:id_ticket/imagenes/:nombre` | Propietario o administrador | Elimina una evidencia del ticket. |
| PATCH | `/api/tickets/:id_ticket/calificar` | Propietario | Registra la calificación de la atención, de 1 a 5. |
| PATCH | `/api/tickets/:id_ticket/cancelar` | Propietario | Cancela el ticket. Solo si está En proceso. |
| PUT | `/api/tickets/:id_ticket/editar` | Propietario | Edita título, descripción, prioridad y categoría. Solo si está En proceso. |
| GET | `/api/tickets/:id_ticket` | Propietario o administrador | Detalle de un ticket por identificador. |

El orden de las rutas importa: las rutas de ruta fija (`/metricas`, `/folio/:folio`) se declaran antes de la ruta dinámica `/:id_ticket`.

### 3.4 Solicitudes de insumos, inventario y kárdex (`/api/solicitudes`)

**Solicitudes**

| Método | Ruta | Acceso | Función |
|---|---|---|---|
| POST | `/api/solicitudes` | Autenticado (con limitación) | Crea una solicitud de insumos para el propio empleado. Requiere observaciones generales y entre 1 y 50 insumos. |
| GET | `/api/solicitudes` | Administrador | Listado paginado de solicitudes con filtros. |
| GET | `/api/solicitudes/metricas` | Administrador | Métricas de solicitudes. |
| GET | `/api/solicitudes/reporte` | Administrador | Solicitudes de un rango de fechas, para reportes. |
| GET | `/api/solicitudes/pendientes` | Administrador | Solicitudes pendientes de decisión. |
| GET | `/api/solicitudes/empleado/:id_empleado` | Propietario o administrador | Solicitudes de un empleado. |
| GET | `/api/solicitudes/folio/:folio` | Propietario o administrador | Detalle de una solicitud por folio. |
| GET | `/api/solicitudes/:id` | Propietario o administrador | Detalle de una solicitud por identificador. |
| PATCH | `/api/solicitudes/:id/items` | Administrador | Guarda la decisión de aprobación por ítem sin cerrar la solicitud. |
| PATCH | `/api/solicitudes/:id/estatus` | Administrador | Acepta o rechaza la solicitud. Al aceptar, exige decisión por ítem y ruta, y descuenta el stock en una sola transacción. |
| PATCH | `/api/solicitudes/:id/ruta` | Soporte o administrador | Fija la sucursal de origen y la de destino. Deben ser distintas. |
| PATCH | `/api/solicitudes/:id/observacion` | Soporte o administrador | Registra la observación única de la solicitud. Una cadena vacía borra la observación. |
| GET | `/api/solicitudes/:id/movimientos` | Administrador | Movimientos de inventario generados por la solicitud. |

**Catálogo de insumos**

| Método | Ruta | Acceso | Función |
|---|---|---|---|
| GET | `/api/solicitudes/insumos` | Autenticado | Catálogo de insumos. El stock no se entrega a usuarios sin rol de administrador. |
| POST | `/api/solicitudes/insumos` | Administrador | Alta de insumo. |
| PUT | `/api/solicitudes/insumos/:id` | Administrador | Modificación de un insumo. |
| DELETE | `/api/solicitudes/insumos/:id` | Administrador | Baja de un insumo, sujeta a las reglas de integridad. |
| POST | `/api/solicitudes/insumos/:id/foto` | Administrador | Carga la fotografía del insumo (`multipart/form-data`, campo `foto`). |
| PATCH | `/api/solicitudes/insumos/:id/activo` | Administrador | Habilita o inhabilita el insumo. |
| PATCH | `/api/solicitudes/insumos/:id/visible-publico` | Administrador | Indica si el insumo aparece en la consulta abierta. |
| GET | `/api/solicitudes/insumos/stock-bajo` | Administrador | Insumos con stock igual o inferior al umbral de stock crítico. |
| GET | `/api/solicitudes/insumos/:id/movimientos` | Administrador | Kárdex de un insumo. |
| GET | `/api/solicitudes/insumos/:id/unidades` | Administrador | Piezas de un insumo con control por número de serie. |
| POST | `/api/solicitudes/insumos/:id/unidades/activar` | Administrador | Activa el control por número de serie. |
| POST | `/api/solicitudes/insumos/:id/unidades/desactivar` | Administrador | Desactiva el control por número de serie. |
| PATCH | `/api/solicitudes/insumos/:id/unidades/:idUnidad` | Administrador | Actualiza una pieza. |

**Inventario y movimientos**

| Método | Ruta | Acceso | Función |
|---|---|---|---|
| GET | `/api/solicitudes/inventario` | Autenticado | Inventario resumido. Sin lista de stock para usuarios sin rol de administrador. |
| GET | `/api/solicitudes/inventario/for-user` | Soporte o administrador | Inventario disponible para atender solicitudes. |
| POST | `/api/solicitudes/insumos/:id/entrada` | Administrador | Registra una entrada de piezas. Genera un movimiento de kárdex. |
| GET | `/api/solicitudes/movimientos` | Administrador | Kárdex global, paginado. Respuesta en forma `{ rows, total }`. |
| PUT | `/api/solicitudes/movimientos/:id` | Administrador | Edita una entrada y recalcula los saldos posteriores. |
| GET | `/api/solicitudes/movimientos/mis-salidas` | Autenticado | Salidas destinadas a la sucursal del usuario. Oculta los datos internos del kárdex a usuarios sin rol de administrador. |
| POST | `/api/solicitudes/salidas` | Administrador | Registra una salida interna, con series opcionales y fecha. |
| POST | `/api/solicitudes/salidas/:id/anular` | Administrador | Anula una salida. Exige un motivo de 5 a 500 caracteres. La salida no se borra. |
| PUT | `/api/solicitudes/salidas/:id/fecha` | Administrador | Corrige la fecha de una salida. Registra el cambio con su motivo. |
| GET | `/api/solicitudes/salidas/:id/cambios` | Administrador | Historial de correcciones de una salida. |
| GET | `/api/solicitudes/consumo` | Administrador | Reporte de consumo por periodo. |
| GET | `/api/solicitudes/consumo/frecuencia` | Administrador | Frecuencia de consumo por insumo. |

### 3.5 Manuales de incidencias (`/api/manuales`)

| Método | Ruta | Acceso | Función |
|---|---|---|---|
| GET | `/api/manuales` | Autenticado | Listado de manuales, con la URL de consulta de cada PDF. |
| POST | `/api/manuales` | Administrador | Sube un manual PDF (`multipart/form-data`, campo `archivo`). |
| POST | `/api/manuales/batch` | Administrador | Sube varios manuales en una sola petición. |
| PUT | `/api/manuales/:id` | Administrador | Modifica los datos del manual. |
| POST | `/api/manuales/:id/reemplazar` | Administrador | Reemplaza el archivo PDF de un manual (`multipart/form-data`). |
| PUT | `/api/manuales/:id/portada` | Administrador | Carga la portada en JPEG (cuerpo binario, límite de 1 MB). |
| DELETE | `/api/manuales/:id` | Administrador | Elimina un manual. |

El PDF de un manual se consulta por su URL de almacenamiento. Esa consulta exige sesión válida (véase la sección 6).

### 3.6 Base de conocimiento (`/api/conocimiento`)

| Método | Ruta | Acceso | Función |
|---|---|---|---|
| GET | `/api/conocimiento` | Autenticado | Índice de artículos y documentos visibles. Acepta filtros por tipo y categoría. Los no administradores solo ven los publicados. |
| GET | `/api/conocimiento/buscar` | Autenticado | Búsqueda por texto en títulos, etiquetas y contenido. Acepta `q`, `tipo`, `categoria` y `limite`. |
| GET | `/api/conocimiento/articulos` | Administrador | Listado de artículos, con borradores. |
| GET | `/api/conocimiento/articulos/:id` | Autenticado | Detalle de un artículo. Los borradores solo los ve un administrador. |
| POST | `/api/conocimiento/articulos` | Administrador | Crea un artículo. Responde `201`. |
| PUT | `/api/conocimiento/articulos/:id` | Administrador | Modifica un artículo. |
| DELETE | `/api/conocimiento/articulos/:id` | Administrador | Elimina un artículo. |
| POST | `/api/conocimiento/articulos/:id/voto` | Autenticado | Registra o cambia el voto de utilidad del empleado. Cuerpo: `{ "util": true }`. Un voto por empleado y artículo. |
| POST | `/api/conocimiento/imagenes` | Administrador | Sube una imagen para usar en un artículo (`multipart/form-data`). Responde `201` con su URL. |

### 3.7 Monitor del sistema (`/api/monitor`)

| Método | Ruta | Acceso | Función |
|---|---|---|---|
| GET | `/api/monitor/sistema` | Administrador | Estado técnico del sistema para el panel de administración. |

### 3.8 Comprobación de estado y recursos de empleado

| Método | Ruta | Acceso | Función |
|---|---|---|---|
| GET | `/api/ping` | Público | Comprobación de disponibilidad. Responde con un estado y un mensaje fijo. |
| GET | `/api/health` | Autenticado | Estado operativo del servicio: tiempo activo y uso de recursos. |
| GET | `/api/empleados/:id/foto` | Propietario o administrador | Fotografía de perfil del empleado. Responde la imagen, `404` si no existe y `403` si el solicitante no tiene permiso. |

---

## 4. Limitación de frecuencia de peticiones

Los flujos críticos tienen límites de frecuencia. Al alcanzarlos, la respuesta es `429` con un mensaje que indica cuándo se puede volver a intentar. La verificación ocurre antes de validar el cuerpo de la petición.

| Flujo | Ventana | Criterio |
|---|---|---|
| Inicio de sesión | 15 minutos | Por origen de la conexión y, por separado, por correo. |
| Recuperación de acceso (`recuperar`, `verificar-codigo`, `reset-password`) | 15 minutos | Por origen de la conexión. |
| Cierre de sesión | 15 minutos | Por origen de la conexión. |
| Renovación de token | 15 minutos | Por origen de la conexión. |
| Inicio de sesión federado (`zoho/login`) | 15 minutos | Por origen de la conexión. |
| Creación de tickets | 1 hora | Por cuenta autenticada. |
| Creación de solicitudes de insumos | 1 hora | Por cuenta autenticada. |

Ejemplo de respuesta al alcanzar el límite de inicio de sesión:

```json
{ "error": "Demasiados intentos de inicio de sesion. Intenta de nuevo en 15 minutos." }
```

Los contadores se mantienen en memoria del proceso. Se reinician al reiniciar el servidor y no se comparten entre varias instancias. Esta limitación se registra en la sección 6.

---

## 5. Ejemplos representativos

Los ejemplos son ilustrativos. El correo `usuario@empresa.test` y los nombres son ficticios: el servidor exige un correo del dominio corporativo, de modo que una petición real con esa dirección respondería `422`. Los tokens son cadenas simuladas.

### 5.1 Autenticación

**Solicitud**

```http
POST /api/auth/login HTTP/1.1
Content-Type: application/json
x-requested-with: fetch

{
  "email": "usuario@empresa.test",
  "password": "<contraseña-ficticia>"
}
```

**Respuesta de éxito** (`200`). Además se emite la cookie de sesión `httpOnly`, que no aparece en el cuerpo.

```json
{
  "ok": true,
  "id_acceso": 9120,
  "usuario": {
    "id_empleado": 57,
    "num_empleado": "EMP-0057",
    "nombre": "Nombre",
    "ap_paterno": "Apellido",
    "ap_materno": "Ejemplo",
    "email": "usuario@empresa.test",
    "id_rol": 2,
    "rol": "usuario",
    "departamento": "Departamento Ejemplo",
    "id_departamento": 4,
    "id_sucursal": 2,
    "sucursal": "Sucursal Ejemplo",
    "foto_url": "/api/empleados/57/foto?v=1764777600000"
  }
}
```

El campo `foto_url` es `null` cuando el empleado no tiene fotografía. El parámetro `v` es una marca de versión que cambia cuando la fotografía se sincroniza.

**Respuesta de credenciales incorrectas** (`401`):

```json
{ "error": "Correo o contraseña incorrectos" }
```

**Respuesta de validación** (`422`), cuando falta la contraseña:

```json
{
  "error": "Datos inválidos",
  "errores": [
    { "campo": "password", "mensaje": "La contraseña es requerida" }
  ]
}
```

### 5.2 Creación de ticket con evidencias

**Solicitud** (`multipart/form-data`)

```http
POST /api/tickets HTTP/1.1
x-requested-with: fetch
Content-Type: multipart/form-data; boundary=----EjemploLimite

------EjemploLimite
Content-Disposition: form-data; name="titulo"

Equipo sin conexión en área de recepción
------EjemploLimite
Content-Disposition: form-data; name="descripcion"

El equipo no obtiene dirección de red desde la mañana.
------EjemploLimite
Content-Disposition: form-data; name="prioridad"

Alta
------EjemploLimite
Content-Disposition: form-data; name="id_categoria"

3
------EjemploLimite
Content-Disposition: form-data; name="evidencias"; filename="captura.jpg"
Content-Type: image/jpeg

<contenido binario simulado>
------EjemploLimite--
```

**Respuesta de éxito** (`201`):

```json
{
  "ok": true,
  "id_ticket": 412,
  "folio_ticket": "ST-202612-0031",
  "imagenes": 1
}
```

**Respuesta de validación** (`422`), cuando el título está vacío:

```json
{
  "error": "Datos inválidos",
  "errores": [
    { "campo": "titulo", "mensaje": "El título es requerido" }
  ]
}
```

### 5.3 Solicitud de insumos y resolución transaccional

El flujo se realiza en tres pasos. Cada paso es independiente, pero la resolución final (`estatus` a `Aceptado`) ocurre en una sola transacción de base de datos.

**Paso 1. Creación por el empleado** (`201`)

```json
// POST /api/solicitudes
{
  "prioridad": "Media",
  "id_empleado": 57,
  "insumos": [
    { "id_insumo": 21, "cantidad": 3, "descripcion": "Para la mesa de recepción" }
  ],
  "observaciones_generales": "Reposición mensual del área de recepción."
}
```

```json
{
  "ok": true,
  "id_solicitud": 88,
  "folio_solicitud": "SOL-202612-0014",
  "observacion": "Reposición mensual del área de recepción."
}
```

**Paso 2. Decisión por ítem por parte del administrador** (`200`)

```json
// PATCH /api/solicitudes/88/items
{
  "items": [
    { "id_solicitud_insumo": 140, "aprobado": 1, "cantidad": 2 }
  ]
}
```

```json
{ "ok": true }
```

**Paso 3. Aceptación con ruta** (`200`). Al aceptar, el servidor verifica que la solicitud siga abierta, que cada ítem tenga decisión y que haya stock suficiente. Descuenta el stock y cierra la solicitud en la misma transacción. Si cualquier verificación falla, la transacción se revierte.

```json
// PATCH /api/solicitudes/88/estatus
{
  "estatus": "Aceptado",
  "id_sucursal_origen": 1,
  "id_sucursal_destino": 2,
  "items": [
    { "id_solicitud_insumo": 140, "aprobado": 1, "cantidad": 2 }
  ]
}
```

```json
{ "ok": true }
```

**Respuesta de conflicto** (`409`), cuando la solicitud ya fue cerrada:

```json
{ "error": "La solicitud ya está cerrada" }
```

**Respuesta de conflicto** (`409`), cuando un insumo está inhabilitado:

```json
{ "error": "\"Insumo Ejemplo\" está inhabilitado; niégalo o habilítalo antes de aceptar" }
```

### 5.4 Historial paginado de accesos

**Solicitud**

```http
GET /api/auth/accesos/57?page=2&limit=2 HTTP/1.1
Authorization: Bearer <token-simulado>
```

Alternativamente, la misma petición puede llegar con la cookie de sesión, sin cabecera `Authorization`.

**Respuesta** (`200`):

```json
{
  "data": [
    { "id_acceso": 9104, "fecha_entrada": "2026-12-03T08:12:45.000Z", "fecha_salida": "2026-12-03T12:01:10.000Z" },
    { "id_acceso": 9087, "fecha_entrada": "2026-12-02T08:05:31.000Z", "fecha_salida": null }
  ],
  "total": 7,
  "page": 2,
  "limit": 2,
  "pages": 4
}
```

---

## 6. Excepciones y observaciones del contrato

Esta sección recoge las diferencias verificadas entre las convenciones generales y el comportamiento real del servidor.

| Id | Tema | Comportamiento real | Recomendación |
|---|---|---|---|
| C1 | Forma de los listados | Hay tres formas: arreglo (catálogos y algunos listados), sobre paginado y, en los movimientos de inventario, `{ rows, total }` sin `page`, `limit` ni `pages`. | Unificar en el sobre paginado para los listados que dependen de `page`. |
| C2 | Revocación de sesión | La versión de sesión se guarda en caché durante 10 segundos. Un token revocado puede seguir válido ese lapso. | Documentar el intervalo como parte del contrato, o invalidar la caché al cerrar sesión. |
| C3 | Cierre sin token válido | Si la petición de cierre no trae un token válido, no se incrementa la versión de sesión. | Aceptable para el flujo de pestañas cerradas; debe conocerse para el análisis de sesiones. |
| C4 | Cabecera Bearer | El servidor la acepta, pero la aplicación web no la usa. | Mantener solo si hay clientes que la necesiten; de lo contrario, retirarla del contrato. |
| C5 | Estado operativo | `/api/health` requiere sesión, pero cualquier empleado autenticado puede consultarlo, no solo los administradores. Incluye indicadores de uso del servicio. | Restringir a administrador o reducir la respuesta a estado y tiempo activo. |
| C6 | Archivos de catálogo | Las imágenes de insumos y de conocimiento se sirven por su URL sin sesión. Los PDF de manuales y las evidencias de tickets sí exigen sesión y, en el caso de evidencias, propiedad o rol administrador. | Evaluar si las imágenes de conocimiento deben quedar tras sesión. |
| C7 | Respuesta de mutaciones | Algunas mutaciones devuelven solo `{ ok: true }` y no el recurso actualizado. | Devolver el recurso cuando el cliente lo necesite para actualizar su estado. |
| C8 | Almacenamiento de contadores | Los límites de frecuencia se guardan en memoria del proceso. | Aceptable para una instancia única; debe revisarse si el servicio escala. |
| C9 | Ejemplos de correo | Los ejemplos de la sección 5 usan un correo ficticio que el validador no aceptaría. | Los ejemplos muestran la forma del intercambio, no un caso real de éxito. |

---

<p align="center">
  <sub>© Precision Truck Parts, Parts and Accessories, S.A. de C.V. (PTP by Refividrio). Software propietario, de uso institucional y de documentación académica o de ingeniería.</sub>
</p>

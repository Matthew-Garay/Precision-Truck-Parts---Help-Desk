# Seguridad y auditoría informática

**Sistema:** PTP by Refividrio: HelpDesk y gestión de inventario TI.
**Titularidad:** software propietario de la organización. Uso institucional y documentación académica o de ingeniería.
**Naturaleza del documento:** contrasta las medidas de seguridad y trazabilidad descritas con el código del repositorio. No es un manual de operación ni un informe de prueba de penetración. Omite configuraciones, identificadores, credenciales y parámetros de despliegue.

**Método.** Lectura del código del servidor, del cliente y del esquema de base de datos, búsqueda de patrones y consultas de solo lectura sobre el historial y los archivos versionados. No se ejecutaron ataques ni pruebas de intrusión. Los conteos sobre el historial se reportan sin reproducir valores sensibles.

**Severidad.** *Alta:* exposición de datos personales o credenciales, o pérdida de integridad sin detección. *Media:* debilitamiento de un control que requiere condiciones adicionales para explotarse. *Baja:* diferencia de diseño o recomendación de endurecimiento.

Los hallazgos se numeran S-1 a S-16 y se desarrollan dentro de cada bloque.

---

## 1. Enfoque de defensa en profundidad y criterios de auditoría

### 1.1 Principios rectores

| Principio | Aplicación verificada | Límite identificado |
|---|---|---|
| **Denegación por defecto** | Las rutas de administración quedan protegidas por guardas a nivel de router. Si una consulta de permisos falla, el permiso se niega. | Algunas lecturas son públicas por diseño, como las imágenes de insumos y de conocimiento (S-13). |
| **Mínimo privilegio** | El empleado no recibe cantidades ni disponibilidad de inventario. Los eventos en tiempo real se dirigen a una sala personal o a la de administradores. El usuario de la base de datos no tiene privilegios de definición de estructuras. | No existe un nivel intermedio de permisos por función de inventario. |
| **Separación de responsabilidades** | Aprobar solicitudes, cambiar su estatus, registrar y corregir entradas y salidas, y anular salidas son funciones exclusivas de administradores. Las observaciones y la ruta de las solicitudes se reservan a Soporte Técnico o a administradores. | Un administrador puede aprobar su propia solicitud (S-4). |
| **Integridad transaccional** | Folios y existencias se generan dentro de transacciones con bloqueo de filas (`FOR UPDATE`). Las operaciones compuestas revierten ante un error. | El historial de tickets se escribe fuera de la transacción (S-5). |
| **Trazabilidad** | Accesos, cambios de tickets, kárdex, cambios de fecha de salidas y anulaciones dejan registro. | Hay lagunas: intentos fallidos de inicio, cambios administrativos de personal y ausencia de valor anterior en las correcciones de entradas (S-6, S-7). |
| **Defensa en la salida** | En producción, los errores internos devuelven un mensaje genérico y se omite el detalle técnico. | Algunas respuestas de validación revelan la lista de dominios aceptados (S-10). |

### 1.2 Capas de control

```mermaid
flowchart TD
    A["Perímetro: transporte cifrado en el proxy y cabeceras HTTP"] --> B["Política de origen y protección anti-CSRF"]
    B --> C["Límite de frecuencia por ruta"]
    C --> D["Identidad: sesión firmada y versión de sesión vigente"]
    D --> E["Autorización: rol, departamento y propiedad"]
    E --> F["Validación de esquemas y tipos"]
    F --> G["Lógica de negocio en transacción con bloqueos"]
    G --> H["Consultas parametrizadas"]
    H --> I["Registros de auditoría: accesos, tickets, kárdex"]
```

Cada capa asume que las anteriores pueden fallar. Las limitaciones de cada una se describen en su bloque correspondiente.

### 1.3 Criterios de auditoría

- **Alcance:** código del servidor, del cliente y del esquema; historial del repositorio en lo relativo a exposición de datos.
- **Criterio de conformidad:** un control se considera verificado cuando su comportamiento se encuentra en el código y no depende solo de la documentación.
- **Limitaciones de esta revisión:** no se hicieron pruebas dinámicas de penetración; la revisión de inyección es por patrones y no exhaustiva; la concurrencia de folios no se midió bajo carga; el análisis de dependencias de terceros no se ejecutó en esta revisión.

---

## 2. Gestión de identidad, contraseñas, tokens y control de acceso

### 2.1 Almacenamiento de credenciales

- **Hash adaptativo.** Las contraseñas se almacenan con bcrypt y coste de 12 rondas en el alta de empleado, en la actualización de perfil y en el restablecimiento. La referencia que iguala los tiempos de inicio de sesión también usa 12 rondas.
- **Códigos temporales.** Los códigos de recuperación usan bcrypt con coste 10. El coste es menor que el de las contraseñas; el código vive diez minutos y admite cinco intentos. La decisión no está documentada en el código.
- **Exclusión del hash.** La columna del hash solo se lee en dos flujos: la comparación del inicio de sesión y la validación del restablecimiento. Ninguna respuesta HTTP la incluye, y el código del servidor no usa consultas `SELECT *`.
- **Igualación de tiempos en el inicio de sesión.** Si la cuenta no existe o está eliminada, el servidor ejecuta igualmente una comparación de bcrypt con 12 rondas. La contraseña se valida antes de revelar si la cuenta está inactiva.
- **Política de complejidad.** Mínimo 8 caracteres, al menos una mayúscula, un número y un carácter especial. Se aplica en el servidor mediante un esquema común de validación. El inicio de sesión solo exige que la contraseña no esté vacía, lo cual es correcto: la política se aplica al establecerla, no al comprobarla.

### 2.2 Política de correo corporativo

La validación se aplica en el inicio de sesión, en la recuperación y en el inicio federado. Ocho comprobaciones en orden:

1. Cadena no vacía.
2. Longitud total de hasta 254 caracteres.
3. Solo ASCII imprimible. Este paso bloquea caracteres de control y homógrafos Unicode.
4. Sin espacios.
5. Exactamente una arroba, con parte local y dominio.
6. Parte local de hasta 64 caracteres, en formato *dot-atom* de RFC 5322.
7. Dominio de hasta 253 caracteres con etiquetas válidas según RFC 1123.
8. Coincidencia **exacta** con la lista de dominios permitidos, tras normalizar a minúsculas. Esto rechaza subdominios y dominios parecidos.

La lista se configura fuera del código. Si no se configura, se usa una lista de respaldo que contiene dominios institucionales reales (S-11).

**S-10. Revelación de dominios aceptados (severidad baja).** El inicio de sesión valida el correo antes de consultar la cuenta. Un correo con dominio no permitido recibe un error 422 que incluye la lista de dominios aceptados, y la recuperación devuelve la misma información con 400. Ambas respuestas son accesibles sin autenticación. No revelan qué cuentas existen, pero sí los dominios corporativos. Recomendación: responder con un mensaje genérico de formato.

**S-11. Dominios institucionales en la lista de respaldo (severidad baja).** El comentario del módulo indica que los dominios no se escriben en el repositorio para no exponerlos. La lista de respaldo del código contiene dominios reales, así que la intención declarada no se cumple. Recomendación: usar un marcador neutro en el código y cargar la lista solo desde la configuración.

### 2.3 Recuperación de contraseña

| Control | Verificación | Residual |
|---|---|---|
| Código de un solo uso de 6 dígitos | Generado con un generador criptográfico. | Ninguno identificado. |
| Almacenamiento del código | Se guarda como hash bcrypt de coste 10. | Ninguno identificado. |
| Vigencia | 10 minutos. Las entradas vencidas se eliminan en una limpieza periódica cada 30 minutos. | Ninguno identificado. |
| Intentos | Límite de cinco intentos por código. | Ninguno identificado. |
| Consumo | La entrada se elimina al restablecer la contraseña. | Ninguno identificado. |
| Token de restablecimiento | No existe un token separado. La verificación exitosa marca la entrada y se reutiliza en el restablecimiento. | Ver S-1. |
| Respuesta genérica | Las cuentas inexistentes e inactivas reciben el mismo mensaje de confirmación. | Ver S-2 para los tiempos y el error de envío. |
| Límite de solicitudes | 5 solicitudes por 15 minutos, por dirección de origen. | No se limita por cuenta (S-2). |
| Persistencia | Las entradas se guardan en un archivo local excluido del control de versiones. | Ninguno identificado. |

**S-1. Verificación no ligada a la sesión (severidad media).** Al presentar el código correcto, la entrada queda marcada como verificada. El restablecimiento acepta esa marca sin volver a pedir el código, y la entrada se identifica solo por el correo. Quien conozca el correo puede completar el restablecimiento durante los diez minutos posteriores a una verificación exitosa, aunque no haya presentado el código él mismo. Para explotarlo debe coincidir con esa ventana, por lo que el riesgo es limitado, pero el control no vincula la verificación con quien la realizó. Recomendación: ligar la verificación a un identificador de solicitud que solo conozca el solicitante, o exigir el código de nuevo en el restablecimiento.

**S-2. Diferencias observables en la recuperación (severidad media).** Tres diferencias permiten distinguir cuentas activas aunque el texto de la respuesta sea idéntico:

1. **Tiempo.** Para una cuenta inexistente o inactiva, la respuesta es inmediata. Para una cuenta activa, el servidor genera un hash de coste 10 y envía el correo.
2. **Error de envío.** Si el envío del correo falla, el servidor responde 500 solo para cuentas activas existentes.
3. **Límite por origen.** El límite de solicitudes es por dirección de origen y no por cuenta. Un atacante con varias direcciones puede generar nuevos códigos para una misma cuenta.

Recomendación: igualar el trabajo de ambos caminos, responder de forma uniforme ante fallos de envío y limitar también por cuenta.

### 2.4 Tokens de sesión

- **Vigencia.** 12 horas, igual que la cookie de sesión.
- **Contenido.** El token lleva el identificador del empleado, el rol y la versión de sesión. El departamento no viaja en el token: se consulta en cada petición que lo requiere.
- **Cookie.** `httpOnly`, `SameSite=Lax`, ruta raíz. Se marca como `Secure` cuando el origen público es HTTPS.
- **Verificación de versión.** Cada petición compara la versión del token con la versión vigente del empleado. La versión se guarda en memoria durante 10 segundos. Al cerrar sesión o dar de baja a un empleado, la entrada se elimina en el momento, así que la revocación es inmediata dentro del mismo proceso.
- **Cierre de sesión.** Con un token válido, el cierre incrementa la versión de sesión y revoca **todas** las sesiones del empleado en todos sus dispositivos. Es una decisión de diseño que no requiere mantener una lista de tokens revocados.
- **Renovación.** Requiere un token vigente y una cuenta activa. Emite un token nuevo de 12 horas. Se limita a 60 solicitudes por 15 minutos.
- **Canales.** El servidor acepta el token en la cabecera de autorización o en la cookie, con prioridad para la cabecera.
- **Tiempo real.** La conexión de Socket.IO verifica la misma cookie y la versión vigente en el momento del saludo inicial. Un token revocado no puede unirse a una sala.

**S-14. Cierre sin token válido (severidad baja).** Si el cierre llega sin un token válido, no revoca ninguna sesión. Recomendación: documentar el efecto y, si se considera necesario, exigir sesión válida para registrar la salida.

**Duración absoluta (severidad baja).** La renovación no tiene un límite absoluto de vida. Una sesión activa puede renovarse de forma indefinida mientras el token siga siendo válido. Es un compromiso aceptado para el uso diario; la revocación inmediata lo mitiga.

**Revocación entre procesos.** La caché de versión es local al proceso. Con más de una instancia, la revocación podría tardar hasta 10 segundos en otras instancias. El diseño actual supone una sola instancia.

### 2.5 Autenticación federada (OIDC)

El inicio con la cuenta corporativa del proveedor de identidad usa el flujo de código de autorización del lado del servidor. Verificado:

- El intercambio del código y la validación del token de identidad ocurren en el servidor.
- El parámetro `state` tiene 24 bytes aleatorios. Se guarda en una cookie `httpOnly` de 10 minutos, con ruta restringida, y se compara con el valor recibido al volver del proveedor.
- El servidor comprueba la audiencia (identificador del cliente) y la fecha de expiración del token de identidad.
- El correo se empareja solo con un empleado existente y activo. **El inicio federado no crea cuentas.** El correo se valida además con la política de correo corporativo.
- La sesión que se emite es el mismo token de 12 horas del inicio local, y el inicio queda registrado en el historial de accesos.

**S-3. Validación incompleta de los reclamos del token de identidad (severidad media).** El payload del token de identidad se decodifica sin verificar su firma. La especificación OIDC permite omitir esa verificación cuando el token se obtiene directamente del punto de intercambio sobre TLS, pero el código tampoco comprueba el emisor (`iss`), si el correo está verificado (`email_verified`) ni el `nonce`. Con el canal TLS, el riesgo es bajo en condiciones normales, pero cualquier cambio futuro que obtenga tokens por otra vía quedaría sin defensa. Recomendación: validar `iss`, exigir `email_verified` y, si el flujo lo permite, usar `nonce`.

### 2.6 Autorización por roles, departamento y propiedad

| Guarda | Condición de paso | Respuesta si falla | Observación |
|---|---|---|---|
| Autenticación | Token válido y versión vigente. | 401 | Se aplica antes que cualquier otra guarda. |
| Propiedad o administrador | Rol administrador, o identificador del recurso igual al del empleado. | 403 | Se usa en historial de accesos, perfil y ficha individual de empleado. |
| Administrador | Rol administrador. | 403 | Se aplica a nivel de router a todas las rutas de administración posteriores y por ruta en los módulos de inventario, tickets y conocimiento. |
| Soporte Técnico o administrador | Rol administrador, o pertenencia al departamento de Soporte Técnico consultada en la base en cada petición. | 403 | Fallo cerrado: si la consulta falla, se niega. |
| Evidencias de ticket | Dueño del ticket o administrador. | 403 (404 si el folio no existe) | La diferencia 404/403 permite inferir la existencia de un folio (riesgo aceptado). |

**Identificación del departamento por nombre.** El permiso de Soporte Técnico se asigna por el nombre del departamento y no por un identificador. Un cambio de nombre en el catálogo retira el permiso sin aviso. Es un compromiso de diseño que debe gestionarse operativamente.

**S-4. Autoaprobación de solicitudes (severidad media).** Solo los administradores pueden aprobar o cambiar el estatus de una solicitud. El código no verifica que el administrador que aprueba no sea el solicitante. Un administrador puede, por tanto, aprobar sus propias solicitudes de insumos. La separación de funciones depende de la disciplina operativa. Recomendación: impedir que el solicitante apruebe su propia solicitud, o exigir una segunda aprobación cuando el solicitante es administrador.

**S-16. Ausencia de segundo factor para administradores (severidad media).** Las cuentas con rol administrador se autentican solo con contraseña. Esas cuentas tienen acceso a aprobaciones, a la anulación de salidas, a las entradas de inventario y a la gestión de personal. No hay autenticación multifactor. Recomendación: incorporar un segundo factor para cuentas administrativas.

---

## 3. Protección de la API, validación de entradas y manejo seguro de archivos

### 3.1 Protección anti-CSRF

- Toda petición que modifica estado (POST, PUT, PATCH, DELETE) debe incluir la cabecera de solicitud asistida (`X-Requested-With`). GET, HEAD y OPTIONS no se verifican.
- Un formulario o un recurso de otro sitio no puede añadir una cabecera personalizada sin una verificación previa, y el servidor solo permite un origen con credenciales.
- Las rutas exentas son un conjunto cerrado y se comparan por ruta exacta, no por sufijo: inicio de sesión, cierre de sesión, recuperación, verificación de código y restablecimiento. La verificación se aplica a seis de los siete módulos de rutas; el módulo de monitoreo solo expone lecturas.
- **Consecuencia de la exención del inicio de sesión.** Al no existir una sesión previa, un atacante puede forzar el inicio de sesión de la víctima con una cuenta suya. Su efecto se considera bajo y no se evaluó en detalle.

### 3.2 Limitación de frecuencia

| Ruta | Límite | Clave |
|---|---|---|
| Inicio de sesión | 10 intentos por 15 minutos | Dirección de origen |
| Inicio de sesión | 5 intentos por 15 minutos | Cuenta de correo |
| Recuperación de contraseña | 5 solicitudes por 15 minutos | Dirección de origen |
| Cierre de sesión | 30 solicitudes por 15 minutos | Dirección de origen |
| Renovación de token | 60 solicitudes por 15 minutos | Dirección de origen |
| Inicio federado | 20 solicitudes por 15 minutos | Dirección de origen |
| Creación de tickets | 30 por hora | Dirección de origen |
| Creación de solicitudes | 20 por hora | Dirección de origen |

En producción el servidor confía en un único salto del proxy inverso para obtener la dirección del cliente. En desarrollo solo confía en el bucle local. Confiar en cabeceras enviadas por cualquier origen permitiría eludir el límite. Los contadores viven en memoria del proceso: se reinician al reiniciar el servicio y no se comparten entre instancias (ver 2.4).

### 3.3 Cabeceras HTTP, política de contenido y origen

| Control | Configuración verificada |
|---|---|
| Política de contenido | Scripts solo del propio origen. Objetos bloqueados. Imágenes del propio origen, datos y blobs. Conexiones al propio origen y al canal de tiempo real. Marcos solo del propio origen. Estilos en línea permitidos y un origen externo para fuentes tipográficas (S-15). |
| Transporte seguro | HSTS con la configuración por omisión del middleware, porque la aplicación no la desactiva. |
| Tipo de contenido | `X-Content-Type-Options: nosniff`. |
| Política de referencia | `strict-origin-when-cross-origin`. |
| Anti-enmarcado | `frame-ancestors` limitado al propio origen. La cabecera `X-Frame-Options` está desactivada. |
| Políticas entre orígenes | Política de recursos entre orígenes en `cross-origin` para todas las respuestas (S-8). Política de apertura entre orígenes desactivada. |
| Políticas de contenido entre dominios | Ninguna permitida. |
| Origen cruzado (CORS) | Un único origen permitido, con credenciales. |

**S-8. Política de recursos entre orígenes relajada para todo el sitio (severidad baja).** El comentario de la configuración indica que la política se relaja para que el visor de PDF pueda leer los archivos. En el código, sin embargo, la relajación aplica a todas las respuestas, no solo a los PDF. La excepción no está acotada. Recomendación: limitar la cabecera a las rutas de archivos que lo requieren.

**S-15. Estilos en línea y origen externo de fuentes (severidad baja).** La política de contenido permite estilos en línea y el origen de una fuente tipográfica externa. Ambas cosas reducen la rigidez de la política. Recomendación: sustituir los estilos en línea por hojas de estilo y alojar la fuente localmente.

### 3.4 Validación de entradas y manejo de errores

- **Esquemas tipados.** Las rutas validan el cuerpo de la petición con esquemas antes de la lógica de negocio. Un fallo responde 422 con un arreglo de campos y mensajes. El valor recibido no se devuelve.
- **Tamaño de cuerpo.** Las peticiones JSON y de formulario se limitan a 2 MB.
- **Errores en producción.** Los errores internos devuelven un mensaje genérico y omiten el detalle técnico. El detalle solo se incluye fuera de producción. Esta regla se aplica de forma consistente en los controladores revisados.
- **Contenido enriquecido.** Los contenidos con formato se sanitizan en el cliente con una biblioteca de sanitización antes de renderizarse. La defensa frente a contenido malicioso depende, por tanto, del cliente; el servidor no realiza una sanitización equivalente en esta revisión. Severidad: baja.

### 3.5 Prevención de inyección SQL

- Los valores de usuario se pasan como parámetros enlazados en las consultas revisadas.
- Las cláusulas `WHERE`, `ORDER BY` y las listas de columnas que se construyen dinámicamente se forman a partir de fragmentos fijos definidos en el código. Los valores siguen yendo como parámetros.
- La actualización de insumos recorre una lista blanca de campos permitidos.

**S-9. Comodines sin escapar en búsquedas (severidad baja).** Los filtros de texto con `LIKE` envuelven el valor del usuario en `%` sin escapar los caracteres `%` y `_` que el propio usuario pueda introducir. No es una inyección SQL, pero permite comodines no previstos y puede devolver resultados más amplios de lo esperado. Recomendación: escapar esos caracteres antes de usar el valor en `LIKE`.

**Limitación.** La revisión es por patrones y no exhaustiva. No se utilizó una herramienta de análisis estático de seguridad sobre el código del servidor.

### 3.6 Concurrencia, folios y transacciones

- **Folios.** La generación lee el último folio del periodo con `SELECT ... FOR UPDATE`. El formato incluye prefijo, año y mes, y el consecutivo se reinicia cada mes. Las columnas de folio tienen restricción `UNIQUE`. Cuando el periodo aún no tiene folios, el bloqueo recae sobre el rango del índice, lo que depende del comportamiento de InnoDB con el nivel de aislamiento por omisión. Como respaldo, la restricción `UNIQUE` convierte una colisión en un error y no en un duplicado silencioso. **No se verificó con carga concurrente en esta revisión.**
- **Existencias.** Las operaciones que cambian existencias (entradas, salidas, anulaciones y aprobaciones de solicitudes) bloquean la fila del insumo con `FOR UPDATE` antes de modificarla.
- **Transacciones.** El código del servidor contiene 15 bloques de transacción explícita y 46 rutas de reversión en caso de error (conteo de patrones). Las operaciones compuestas se ejecutan dentro de una transacción.
- **Excepción.** El registro de cambios de tickets se escribe fuera de la transacción de la operación principal (S-5).

**S-5. Historial de tickets de mejor esfuerzo (severidad media).** El registro de cambios se escribe con una conexión del pool, fuera de la transacción de la operación que lo origina. Si la inserción falla, el servidor solo emite una advertencia y la operación principal se confirma sin su registro. Además, la cobertura es parcial: el historial registra título, prioridad, estatus y técnico, pero **no** registra cambios de descripción ni de comentarios. Recomendación: escribir el historial dentro de la misma transacción y ampliar la lista de campos auditados.

### 3.7 Manejo seguro de archivos

| Control | Insumos | Evidencias de tickets | Manuales | Base de conocimiento |
|---|---|---|---|---|
| Tamaño máximo | 5 MB | 100 MB | 50 MB | 5 MB |
| Tipo declarado | Lista de tipos de imagen. | Lista de tipos de imagen y de video. | Solo PDF. | Lista de tipos de imagen. |
| Firma binaria | Verificada tras guardar; se elimina el archivo si no coincide. | Tipo detectado por contenido tras guardar; se rechaza si no está en la lista. | Firma de PDF verificada tras guardar; se eliminan los archivos subidos si falla. | Tipo detectado por contenido tras guardar; se elimina si no es imagen. |
| Nombre en disco | Generado en el servidor con bytes aleatorios. | Generado en el servidor con extensión y bytes aleatorios. | Generado en el servidor con bytes aleatorios. | Generado con marca de tiempo y bytes aleatorios. |
| Ruta de escritura | Resuelta con la guarda de ruta. | Resuelta con la guarda de ruta. | Resuelta con la guarda de ruta. | Resuelta con la guarda de ruta. |

**Guarda de ruta.** Antes de leer, escribir o borrar, la ruta solicitada se resuelve y se compara con el directorio base permitido. Se rechazan bytes nulos, se eliminan los segmentos `../` iniciales y se verifica que la ruta resultante quede dentro del directorio base. La guarda se usa en los módulos de subida, de manuales, de evidencias y de conocimiento.

**Servicio de archivos.**

- Los archivos de configuración y de datos internos (extensiones `.json` y `.env`) responden 403 en el área pública.
- La ruta de fotos de perfil del área pública responde 404. Las fotos solo se entregan por una ruta autenticada, con permiso de propietario o de administrador.
- Las evidencias de tickets requieren sesión y permiso de propietario o administrador. Se entregan con cabecera `nosniff` y caché privada de una hora.
- Los manuales requieren sesión.
- Las imágenes de insumos y de la base de conocimiento se sirven **sin sesión** (S-13).

**S-13. Imágenes públicas de insumos y conocimiento (severidad media).** Estos archivos se sirven sin autenticación. Su nombre contiene bytes aleatorios y no es listable, así que la exposición depende de conocer la ruta completa. Es un riesgo aceptado con mitigación parcial; exigir sesión en esas rutas eliminaría la exposición.

**Temporales.** Los archivos rechazados se eliminan en el mismo flujo de la subida. Los temporales de evidencias se limpian por antigüedad.

---

## 4. Evidencia de auditoría y trazabilidad operativa

### 4.1 Historial de accesos

| Atributo | Comportamiento verificado |
|---|---|
| Qué registra | Inicio de sesión exitoso (local o federado) y cierre de sesión, con fecha y hora. |
| Intentos fallidos | **No se registran** (S-7). |
| Inicio de sesión | Cierra los registros abiertos previos del mismo empleado antes de crear uno nuevo. |
| Sesiones huérfanas | Un trabajo cada hora cierra los registros sin salida con más de 12 horas. |
| Retención | El mismo trabajo elimina los registros cerrados con más de 90 días. |
| Consulta | Propietario o administrador. El listado global es exclusivo de administradores. |
| Baja de empleado | Cierra sus sesiones abiertas. |

### 4.2 Historial de cambios de tickets

La tabla registra el identificador del ticket, el actor, el campo cambiado, el valor anterior, el valor nuevo y la fecha.

**Campos cubiertos:** título, prioridad, estatus y técnico asignado.
**Campos no cubiertos:** descripción y comentarios. Un cambio en estos campos no deja huella en el historial.

La escritura es de mejor esfuerzo y está fuera de la transacción (S-5).

### 4.3 Kárdex de inventario

El kárdex registra por movimiento: insumo, tipo (entrada, salida o ajuste), uso, cantidad, existencia anterior, existencia nueva, sucursales de origen y destino, solicitud y salida asociadas, empleado registrante, motivo, fecha del movimiento y fecha de registro.

**Controles en la base de datos verificados:**

- **Aritmética de entradas y salidas.** Una restricción `CHECK` exige que en una entrada la existencia nueva sea la anterior más la cantidad, y que en una salida sea la anterior menos la cantidad.
- **Ajustes sin aritmética.** La misma restricción acepta cualquier valor para el tipo ajuste, porque la condición lo admite de forma incondicional (S-6).
- **Cantidad positiva.** Una restricción exige cantidad mayor que cero.
- **Origen documental excluyente.** Un movimiento no puede referenciar a la vez una solicitud y una salida.

**Reglas de corrección:**

- **Salidas.** Las cantidades no se editan. La fecha se corrige con un registro en una tabla de cambios de salidas, consultable por ruta de administración. La anulación exige un motivo de 5 a 500 caracteres, se registra en una tabla específica de anulaciones y genera un movimiento compensatorio de tipo entrada que devuelve las existencias. El movimiento original no se borra.
- **Entradas.** Pueden corregirse (cantidad, fecha, motivo). La corrección se ejecuta en una transacción que ajusta las existencias de los movimientos posteriores y el stock del insumo. **El movimiento se modifica en su lugar: no se conserva el valor anterior ni el autor de la corrección** (S-6).
- **Bajas de insumos.** La eliminación física solo se permite sin movimientos registrados (409 en caso contrario). En otro caso el insumo se inhabilita.

**S-6. Kárdex no inmutable (severidad alta).** Tres observaciones:

1. Una entrada corregida pierde su valor anterior y su autor. Esto contradice la expectativa de un kárdex inmutable y deja sin evidencia la corrección.
2. Los ajustes no tienen comprobación aritmética en la base de datos, porque la restricción `CHECK` los acepta sin verificación.
3. No existe un proceso automático de conciliación que compare la suma de movimientos con las existencias. El invariante de que el saldo es igual a la suma de movimientos es de diseño y no se verifica en tiempo de ejecución. El análisis de solo lectura descrito en el modelo de datos (hallazgo D11) encontró quiebres de continuidad en el kárdex.

Recomendación: conservar el valor anterior y el autor de cada corrección en una tabla de auditoría, aplicar la aritmética también a los ajustes y ejecutar una conciliación periódica.

### 4.4 Telemetría y registro de errores

- **Telemetría.** Los últimos 50 eventos del servidor, visibles solo para administradores. Se guardan en memoria y se pierden al reiniciar. Es herramienta de operación, no evidencia de auditoría.
- **Registro de errores.** Archivos diarios locales de advertencias y errores, con 30 días de retención. Su operación se describe en el documento de servidor y operación.
- **Ausencia de registro centralizado.** No existe un registro externo al servidor de aplicación ni inmutable.

### 4.5 Brechas de trazabilidad

**S-7. Bitácora incompleta (severidad media).** El código revisado no registra:

- **Intentos fallidos de inicio de sesión.** Solo queda registrado el inicio exitoso. No hay forma de detectar un patrón de intentos sin recurrir a los límites de frecuencia.
- **Restablecimientos de contraseña.** El restablecimiento exitoso no deja registro en ninguna bitácora.
- **Cambios administrativos de personal.** El alta, el cambio de rol y la edición de datos no tienen bitácora propia. La baja deja fecha y administrador en el registro del empleado, pero no el detalle de la acción.

No se encontró en el esquema una tabla de bitácora administrativa general. Recomendación: una tabla de auditoría con actor, acción, objeto, valores anterior y nuevo, y fecha, alimentada desde las rutas de administración.

---

## 5. Endurecimiento de entorno, riesgos aceptados y gestión de incidentes

### 5.1 Controles recomendados para el entorno productivo

- **Transporte cifrado.** El acceso se publica solo por HTTPS en un proxy inverso que termina la conexión. Las cookies de sesión se marcan como seguras cuando el origen público es HTTPS.
- **Escucha restringida.** El servidor de aplicación debe escuchar solo en una interfaz interna, detrás del proxy. Si la dirección configurada no existe, el arranque actual amplía la escucha a todas las interfaces sin confirmación (ver el documento de servidor y operación, H-2).
- **Usuario de base de datos con privilegios mínimos.** La cuenta de la aplicación tiene solo lectura, inserción, actualización, borrado, tablas temporales, bloqueo de tablas y consulta de definiciones de vistas. No tiene privilegios de definición de estructuras. Las migraciones requieren una cuenta distinta, lo que es coherente con este principio.
- **Secretos validados al arranque.** En producción el proceso no inicia sin el secreto de firma de sesiones o con uno de menos de 32 caracteres.
- **Orígenes explícitos.** En producción, el origen público y el origen permitido deben estar configurados; el proceso no arranca si faltan.
- **Respaldos.** Los respaldos de base de datos y de archivos requieren almacenamiento con control de acceso. La verificación de la restauración está pendiente (ver el documento de servidor y operación, H-10 y H-11).

### 5.2 Matriz de riesgos aceptados

| Riesgo | Descripción | Prob. | Impacto | Mitigación vigente | Estado y referencia |
|---|---|---|---|---|---|
| Imágenes públicas de insumos y conocimiento | Se sirven sin sesión; el nombre no es listable. | Baja | Medio | Nombres con bytes aleatorios. | Aceptado (S-13). |
| Verificación de recuperación sin vínculo a la sesión | Ventana de diez minutos tras la verificación. | Baja | Medio | Código de un solo uso y límite de cinco intentos. | Pendiente de corrección (S-1). |
| Diferencias observables en la recuperación | Tiempos, error de envío y límite por origen. | Media | Bajo | Límite de solicitudes por origen. | Pendiente de corrección (S-2). |
| Validación incompleta del token de identidad | Sin `iss`, `email_verified` ni `nonce`. | Baja | Medio | Canal TLS directo con el proveedor. | Pendiente de corrección (S-3). |
| Autoaprobación por administradores | Sin control de separación de funciones. | Media | Medio | Disciplina operativa. | Pendiente de decisión (S-4). |
| Historial de tickets fuera de transacción | Cambios sin registro en caso de fallo. | Baja | Medio | Advertencia en el registro. | Pendiente de corrección (S-5). |
| Kárdex de entradas corregibles | Sin valor anterior ni autor de la corrección. | Media | Alto | Ninguna en el kárdex; la corrección queda reflejada solo en el valor actual. | Pendiente de corrección (S-6). |
| Bitácora incompleta | Sin intentos fallidos ni cambios administrativos. | Alta | Medio | Límites de frecuencia y registro de accesos exitosos. | Pendiente de decisión (S-7). |
| Telemetría en memoria | Se pierde al reiniciar. | Alta | Bajo | Solo para administradores; no es evidencia. | Aceptado. |
| Cierre de sesión sin token | No revoca ninguna sesión. | Media | Bajo | Duración de 12 horas; el cierre con token revoca todas las sesiones. | Aceptado (S-14). |
| Enumeración de folios | Diferencia 404/403 en evidencias. | Baja | Bajo | Requiere sesión; el folio no se trata como secreto. | Aceptado. |
| Contadores de frecuencia en memoria | No se comparten entre instancias. | Baja | Bajo | Diseño de una sola instancia. | Aceptado mientras haya una instancia. |
| Ausencia de segundo factor para administradores | Cuentas administrativas sin autenticación multifactor. | Media | Alto | Límites de frecuencia y revocación de sesiones. | Pendiente de decisión (S-16). |
| Dependencias de terceros | Sin análisis de vulnerabilidades en esta revisión. | Desconocida | Variable | Revisión periódica recomendada. | No evaluado en esta revisión. |
| Credenciales de prueba en integración continua | Credenciales de un servicio de prueba en texto plano. | Baja | Bajo | Entorno de prueba del flujo de integración. | Pendiente de traslado a secretos (S-12). |

### 5.3 Exposición histórica en el control de versiones

**Hechos verificados** (conteos y patrones; no se reproducen los valores):

- El historial contiene 1468 confirmaciones en todas las referencias.
- Un archivo de datos de semilla sigue versionado. Contiene una inserción de un empleado con datos de contacto de una persona, y esa versión aparece en tres confirmaciones.
- Un archivo de creación de usuario de base de datos para despliegue sigue versionado y contiene una cláusula con la contraseña escrita directamente.
- El flujo de integración continua define credenciales de un servicio de prueba en texto plano.
- Tres documentos versionados contienen direcciones de red: dos en un documento de operación anterior y una en un documento de seguridad anterior. Además, las especificaciones y los planes del monitor contienen 21 líneas con patrones de direcciones.
- Hay tres entradas residuales en la lista de reservas (`stash`) y 328 referencias locales en un espacio de nombres auxiliar.
- No hay líneas de coautoría en ninguna confirmación de ninguna referencia.

**S-12. Exposición de credenciales y datos personales en el historial (severidad alta).** Los archivos sensibles siguen en la versión actual y en el historial. El borrador anterior de este documento daba por completada la retirada de la versión actual; esa afirmación era incorrecta.

**Estado de las medidas de respuesta:**

| Medida | Estado verificado |
|---|---|
| Excluir del control de versiones los archivos de datos, respaldos y configuración local | **Parcial.** Existen reglas de exclusión en el archivo de ignorados. No retiran archivos ya versionados. |
| Retirar de la versión actual los archivos sensibles | **Pendiente.** Los archivos siguen versionados. |
| Rotar las credenciales expuestas | **Pendiente.** Acción del titular del sistema; no verificable desde el repositorio. |
| Reescribir el historial para eliminar el material sensible | **Pendiente de decisión.** Es irreversible, obliga a sincronizar a todos los colaboradores y requiere respaldo previo. |
| Retirar referencias residuales (reservas y referencias locales) | **Pendiente.** |
| Revisar la visibilidad del repositorio | **Pendiente de verificación.** No verificable desde el código. |
| Notificar a las personas cuyos datos estuvieron expuestos | **Pendiente de decisión institucional.** |
| Coautoría en el historial | **Verificado:** sin líneas de coautoría en ninguna referencia. |

### 5.4 Gestión de incidentes y lecciones aprendidas

**Respuesta prevista por fases:** detectar la exposición; retirar el material de la versión actual; eliminar el material del historial y rotar credenciales; decidir la notificación a las personas afectadas; documentar la lección.

**Lecciones:**

1. **Los secretos no deben viajar en el código, ni siquiera en pruebas.** Las pruebas deben usar credenciales generadas para la prueba.
2. **Los datos de prueba deben ser sintéticos.** Un dato real en una semilla de pruebas es una exposición.
3. **El historial es parte de la superficie de exposición.** Retirar un archivo de la versión actual no lo retira del historial.
4. **La revisión previa a cada confirmación es un control.** Pero es manual, y no basta sin herramientas automáticas.
5. **No hay análisis automático de secretos en la integración continua.** Su incorporación es una mejora prioritaria (S-12).

### 5.5 Limitaciones de la auditoría

- No se realizaron pruebas dinámicas de penetración ni de concurrencia.
- La revisión de inyección y de patrones de seguridad es por patrones y no exhaustiva.
- El análisis de dependencias de terceros no se ejecutó en esta revisión.
- La telemetría no es persistente y no existe un registro externo inmutable.
- No hay autenticación multifactor para administradores (S-16).
- La restauración de respaldos no está verificada (ver el documento de servidor y operación).

### 5.6 Líneas de mejora priorizadas

1. **Exposición histórica (S-12).** Rotar credenciales, retirar los archivos sensibles de la versión actual, decidir la reescritura del historial y eliminar las referencias residuales. Incorporar análisis automático de secretos en la integración continua.
2. **Recuperación de contraseña (S-1, S-2).** Vincular la verificación a la solicitud, igualar los tiempos de respuesta y limitar también por cuenta.
3. **Federación (S-3).** Validar `iss`, `email_verified` y `nonce`.
4. **Kárdex (S-6).** Conservar el valor anterior y el autor de las correcciones, aplicar la aritmética a los ajustes y establecer una conciliación periódica.
5. **Separación de funciones (S-4).** Impedir la autoaprobación de solicitudes.
6. **Trazabilidad de tickets (S-5, S-7).** Escribir el historial en la transacción, ampliar los campos auditados y registrar intentos fallidos y cambios administrativos en una bitácora única.
7. **Autenticación de administradores (S-16).** Incorporar un segundo factor para cuentas administrativas.
8. **Errores y encabezados (S-8, S-10, S-15).** Acotar la relajación de la política entre orígenes, responder con mensajes genéricos de formato y eliminar los estilos en línea.
9. **Registro centralizado.** Enviar la bitácora a un almacén separado del servidor de aplicación.
10. **Escape de búsquedas (S-9).** Escapar los comodines en los filtros de texto.

---

<p align="center">
  <sub>© Precision Truck Parts, Parts and Accessories, S.A. de C.V. (PTP by Refividrio). Software propietario, de uso institucional y de documentación académica o de ingeniería.</sub>
</p>

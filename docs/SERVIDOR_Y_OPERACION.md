# Servidor y operación

Este documento describe cómo se ejecuta el servidor de Precision HelpDesk, cómo se configura, cómo protege y recupera sus datos, cómo se prueba y cómo se supervisa. Se redactó a partir de la lectura del código del repositorio.

Salvo indicación, cada afirmación se verificó leyendo el código. Las marcas **(ejecutado)** y **(registro)** identifican, respectivamente, resultados de una ejecución realizada para este documento el 5 de diciembre de 2026 y datos tomados de registros fechados que no se volvieron a medir. Los valores de configuración, credenciales, direcciones de red y puertos se omiten por diseño.

Los hallazgos se numeran como H-1 a H-15 y se reúnen dentro de cada bloque.

---

## 1. Arquitectura de ejecución del servidor y entorno

### 1.1 Plataforma y motor

| Componente | Requisito o versión | Observaciones |
|---|---|---|
| Entorno de ejecución | Node.js 22 con módulos ES | Versión usada en la integración continua. El manifiesto del proyecto no declara un rango de versiones. |
| Capa HTTP | Express 5 sobre un servidor HTTP nativo | Socket.IO se monta sobre ese mismo servidor HTTP, no directamente sobre Express. |
| Base de datos | MySQL 8.0 con motor InnoDB | El esquema usa el juego de caracteres utf8mb4 con la colación utf8mb4_unicode_ci. |
| Interfaz | Aplicación compilada a archivos estáticos | En producción, el mismo proceso sirve la interfaz y la API. En desarrollo, la interfaz se sirve desde un servidor aparte con un proxy hacia la API. |

**Zona horaria.** Las funciones de fecha y hora de MySQL usan la zona de la sesión, no la del servidor de base de datos. El pool fija la zona operativa de la institución en cada conexión nueva. Así, las fechas generadas por la base y las generadas por la aplicación coinciden aunque el servidor de base esté configurado en otra zona.

### 1.2 Gestión del pool de conexiones

- Las conexiones a la base se reutilizan mediante un pool. El tamaño es configurable; el valor por omisión es de 20 conexiones.
- Las peticiones que no obtienen una conexión libre esperan en una cola de hasta 200 entradas. El tiempo máximo para establecer una conexión nueva es de 30 segundos.
- El cifrado de la conexión hacia la base se activa solo con una bandera de configuración y solo cuando el host de la base no es local. En ese caso el certificado se verifica.
- Al arrancar, el módulo de base intenta una conexión de prueba. Si falla, reintenta hasta 10 veces con espera creciente (2 segundos por intento, con tope de 30 segundos). Tras el último intento no termina el proceso; el servidor sigue arrancando y las peticiones fallan hasta que la base responde.

**H-1. Comentarios desactualizados.** El comentario del módulo de base indica que el proceso termina con código 1 si la base no responde al arrancar, y que la cola de espera es ilimitada. El código reintenta y la cola tiene límite. La decisión de reintentar favorece la continuidad, pero la documentación interna debe corregirse. Otros comentarios desactualizados se listan en la sección 3.3 y en H-1 al final de la sección 5.

### 1.3 Validación de arranque crítico

Antes de aceptar peticiones, el proceso verifica:

1. **Variables críticas:** el secreto de firma de sesiones, las credenciales de la base de datos y el nombre de la base. Si falta cualquiera, el proceso termina con código 1 y no abre el puerto.
2. **En modo de producción**, además, el origen público de la aplicación y el origen permitido para el navegador. Si falta cualquiera, el proceso termina con código 1.
3. **En modo de producción**, el secreto de firma debe tener al menos 32 caracteres. Si es más corto, el proceso termina con código 1.

El arranque muestra en la consola un resumen del estado de la base, del correo, de los sockets y de los trabajos programados. Ese resumen no se guarda en el registro de errores (sección 4.5).

**H-2. Escucha ampliada ante una dirección inexistente.** Si la dirección de escucha configurada es una dirección IPv4 que el equipo ya no tiene, el servidor escucha en todas las interfaces y solo registra una advertencia. Esto ocurrió el 4 de diciembre a las 23:45 (registro). La conmutación amplía la exposición de la aplicación sin confirmación humana. Se recomienda que el arranque falle en ese caso, con un mensaje claro, en lugar de ampliar el alcance de escucha.

### 1.4 Apagado ordenado ante señales del sistema operativo

Ante una señal de terminación (`SIGTERM` o `SIGINT`), el proceso:

1. Cierra el servidor HTTP, lo que deja de aceptar conexiones nuevas y espera a que las activas terminen.
2. Cierra el pool de conexiones a la base.
3. Termina con código 0.
4. Si el cierre no concluye en 10 segundos, termina con código 1.

Limitaciones verificadas:

- El cierre no cierra explícitamente las conexiones de Socket.IO. Estas dependen del cierre del servidor HTTP o del límite de 10 segundos.
- Los temporizadores de trabajos programados y de limpieza están marcados para no retener el proceso, por lo que no impiden la salida.

**H-3. Excepciones no capturadas.** El manejador de excepciones no capturadas registra el error y no termina el proceso. En los registros aparecen cuatro episodios de este tipo, todos por conflicto de puerto al arrancar: 20 y 21 de noviembre, 24 de noviembre y 3 de diciembre (registro). El código no impide que el proceso permanezca activo sin atender peticiones, y no se verificó el estado del proceso en esos episodios. Se recomienda terminar el proceso ante una excepción no capturada y delegar el reinicio al gestor de procesos del entorno de despliegue.

### 1.5 Reconstrucción del estado tras reinicios

| Estado | Persistencia | Comportamiento al reiniciar |
|---|---|---|
| Alertas ya emitidas (vencimiento de tickets, tickets sin atender, stock crítico) | Archivo local en formato JSON, con escritura atómica (archivo temporal que luego se renombra) | Se cargan al arrancar y evitan repetir alertas. |
| Fecha del último resumen de stock enviado a cada administrador | Mismo archivo local | Un administrador que se conecta recibe el resumen solo si aún no lo recibió ese día. |
| Códigos de recuperación de contraseña | Archivo local en formato JSON | Al cargar se descartan los códigos vencidos. |
| Versión de sesión por empleado | Solo en memoria, con vida de 10 segundos | Se reconstruye desde la base en la siguiente petición. |
| Contadores de telemetría, eventos recientes y correos del día | Solo en memoria | Se reinician con el proceso. |

Si el archivo de alertas falta o está dañado, el servidor arranca con conjuntos vacíos y puede volver a emitir alertas ya enviadas. Es una decisión de diseño que prioriza no perder avisos sobre evitar duplicados. Los dos archivos de estado están excluidos del control de versiones.

### 1.6 Trabajos programados

| Trabajo | Frecuencia | Efecto |
|---|---|---|
| Vencimiento de tickets | Cada 30 minutos | Avisa a los administradores de los tickets en proceso abiertos desde hace 2790 minutos (46,5 horas), antes de que venza el plazo de 48 horas. |
| Sesiones huérfanas | Cada hora | Cierra los registros de acceso sin salida con más de 12 horas. Elimina los registros cerrados con más de 90 días de antigüedad. |
| Stock crítico | Cada 24 horas | Avisa a los administradores de los consumibles con stock igual o menor que el límite único de stock bajo. Reinicia el conjunto de alertas del día. |
| Tickets sin atender | Cada hora | Avisa a los administradores de los tickets en proceso sin técnico asignado durante más de 24 horas. |

Cada ejecución tiene una guarda que evita solapamientos: si la ejecución anterior sigue activa, la nueva se omite.

**H-1 (continuación).** El encabezado del módulo de trabajos programados describe la alerta de stock como horaria y con umbral de 5 unidades. El código la ejecuta cada 24 horas y usa el límite único de stock bajo, que es 1.

---

## 2. Gestión de configuración y política de comunicación

### 2.1 Categorías de configuración

La configuración del servidor se lee de un archivo local excluido del control de versiones. Por categoría, los parámetros son los siguientes.

| Categoría | Qué cubre | Tratamiento si falta |
|---|---|---|
| Secretos de aplicación | Secreto de firma de sesiones y credenciales de la base de datos | Obligatorios. El arranque falla. |
| Identidad y exposición | Origen público de la aplicación, origen permitido para el navegador y dirección de escucha | Obligatorios en producción. En desarrollo existen valores por omisión restrictivos. |
| Operación de la base | Tamaño del pool y cifrado hacia una base remota | Valores por omisión definidos en el código. |
| Correo transaccional | Servidor, cuenta, remitente y bandera de diagnóstico | Opcional. Sin configuración, el correo queda desactivado y el resumen de arranque lo indica. |
| Proveedor externo de acceso | Integración opcional con el proveedor de identidad corporativo | Opcional. El monitor la muestra como desactivada. |
| Herramientas de procesamiento | Ruta alternativa del codificador de video | Opcional. Si no se indica, se usa el binario incluido con la dependencia. |

**Integración continua.** El flujo de integración continua define credenciales de un servicio de base de datos efímero para las pruebas. Son valores de prueba, pero se recomienda gestionarlos como secretos del proveedor de integración continua y no como texto en el repositorio (H-12).

**H-4. Datos de red y de correo en la consola.** El banner de arranque imprime en la salida estándar el servidor y el puerto de correo, así como las direcciones de red locales del equipo. Esa salida no se guarda en el registro de errores, porque el registro solo captura advertencias y errores. Sin embargo, quien tenga acceso a la consola del equipo verá esos datos. Se recomienda mostrar solo la presencia o ausencia de cada servicio.

### 2.2 Comportamiento tolerante ante servicios opcionales

| Servicio | Sin configurar | Si falla durante la operación |
|---|---|---|
| Correo transaccional | El envío se omite sin error. El resumen de arranque indica que los correos están desactivados. | Se registra el error y la respuesta del flujo de recuperación es un error genérico (ver H-6). |
| Proveedor externo de acceso | El monitor lo muestra como desactivado. | El monitor lo muestra con estado de error y su detalle. |
| Procesamiento de video | No aplica: el codificador viene incluido. | Si el codificador falla o tarda más de 150 segundos, se conserva el archivo original y el envío no se pierde. |
| Optimización de imágenes | No aplica. | Si la optimización falla, se conserva la imagen original. Si falla la miniatura, la lista muestra la foto completa. |
| Indexación de manuales PDF | No aplica. | Se ejecuta en segundo plano tres segundos después del arranque y solo produce una advertencia. |

**H-5. Recuperación de contraseña sin correo configurado.** Cuando el correo no está configurado, la función de envío retorna sin enviar nada y sin error. El flujo de recuperación guarda el código, responde con el mensaje "Si el correo existe, recibirás un código en breve" y no entrega ningún código. Un empleado que solicita la recuperación en ese entorno recibe una confirmación falsa y no puede completar el proceso. Se recomienda que, sin correo configurado, el flujo responda con un error explícito, o que el servidor registre una advertencia visible para los administradores.

**H-6. Diferencia de respuesta cuando el envío falla.** Para cuentas inexistentes o inactivas, el flujo responde siempre con el mensaje genérico. Para una cuenta activa, el flujo responde de forma genérica solo si el envío se completa. Si el envío lanza un error, la respuesta es un error 500 con un mensaje que menciona el correo. Esta diferencia permite distinguir cuentas activas cuando el envío falla. Es un efecto limitado, porque solo ocurre durante un fallo del servicio de correo, pero debe corregirse igualando la respuesta en ambos casos.

### 2.3 Política de correo transaccional

- **Único envío:** el código de verificación de 6 dígitos para restablecer la contraseña. Tiene una vigencia de 10 minutos y permite 5 intentos fallidos. El código se almacena como hash, con coste de 10 rondas.
- **Contenido:** el correo incorpora el logotipo como imagen embebida, tres instrucciones de restablecimiento y un aviso de que el mensaje es automático. El contenido dinámico se escapa para evitar inyección de HTML.
- **Decisión registrada:** el 20 de noviembre de 2026 se decidió que el sistema no envía correos de tickets ni de solicitudes (registro en la documentación de operación previa). Esa decisión se mantiene en el código revisado.

### 2.4 Política de notificaciones internas en tiempo real

- **Canal:** Socket.IO. Cada conexión se autentica en el momento del handshake con la cookie de sesión, y se rechazan los tokens de sesiones cerradas.
- **Salas:** cada empleado se une a una sala personal. Los administradores se unen además a una sala común.
- **Eventos emitidos:** `ticket:nuevo`, `ticket:actualizado`, `ticket:en_atencion`, `ticket:confirmado`, `ticket:calificado`, `ticket:sla_warning`, `ticket:sin_atender`, `solicitud:nueva`, `solicitud:actualizada`, `inventario:movimiento` e `insumo:stock_critico`.
- **Sin buzón:** el servidor no guarda notificaciones pendientes. Un usuario desconectado no recibe los eventos ocurridos mientras estaba fuera. La única reemisión automática es la alerta de stock crítico, que se envía a un administrador al conectarse si aún no la recibió ese día.
- **Separación de canales:** el correo se usa solo para el código de recuperación. La operación diaria se comunica por el canal en tiempo real y por las pantallas de la aplicación.

---

## 3. Rendimiento, eficiencia de carga y optimización multimedia

### 3.1 Estrategias en el cliente

- **Carga diferida de pantallas.** Las pantallas del panel de administrador y del panel de usuario, las vistas de impresión y el monitor se cargan bajo demanda, cada una en su propio fragmento de código.
- **Bibliotecas pesadas bajo demanda.** La biblioteca de hojas de cálculo y la de descarga de archivos se cargan solo al exportar.
- **Fragmentos por proveedor.** La compilación separa en fragmentos independientes el núcleo de React, los iconos, la biblioteca de PDF y el cliente de Socket.IO. Esto permite que el navegador conserve en caché las bibliotecas que no cambian entre versiones.
- **Actualización automática de pantallas.** Las pantallas de tablero, historial y personal se actualizan cada 2 minutos. El monitor se actualiza cada 30 segundos por omisión y el intervalo es configurable. Las pantallas de tablero y de tickets reciben además eventos en tiempo real.

### 3.2 Estrategias en el servidor

- **Compresión HTTP.** Las respuestas de 1 KB o más se comprimen con gzip o deflate, con nivel 6.
- **Caché por hash de contenido.** Los archivos de la compilación cuyo nombre incluye un hash se sirven con caché de un año e inmutables. El documento raíz `index.html` se sirve sin caché para que cada usuario reciba la versión vigente. El resto de los archivos estáticos se sirve con caché de un día.
- **Caché de almacenamiento.** Las imágenes del almacenamiento público se sirven con caché de siete días. Los manuales, que requieren sesión, solo se cachean en el navegador durante una hora. Las fotos de perfil se sirven por una ruta autenticada con caché privada de un día.
- **Rutas de autenticación sin caché.** Todas las rutas de autenticación responden con cabeceras que prohíben el almacenamiento.
- **Caché de aplicación en memoria.** Tiene un máximo de 500 entradas, expiración por tiempo y expulsión de la entrada menos usada recientemente. Almacena catálogos, métricas del tablero, listas de insumos y listas de tickets. Las escrituras invalidan las entradas afectadas.
- **Versión de sesión en memoria.** Cada empleado tiene su versión de sesión en caché durante 10 segundos. Al cerrar sesión o dar de baja a un empleado, la entrada se elimina de inmediato. El mapa tiene un tope de 5000 entradas.
- **Límite de tamaño de petición.** El cuerpo JSON y los formularios se limitan a 2 MB.

**H-7. Caché y varias instancias.** La caché de aplicación y la versión de sesión viven en la memoria de cada proceso. Con una sola instancia, la invalidación es inmediata. Si el sistema se escalara a varias instancias, la invalidación de una no llegaría a las demás, y la revocación de sesiones tardaría hasta 10 segundos. Hoy el diseño supone una instancia.

**Medición del servidor.** El servidor registra el número de peticiones, los errores 4xx y 5xx, el tiempo promedio y el tiempo de la última respuesta (verificado en el código de telemetría).

**H-8. Percentiles e historial del monitor no implementados.** La especificación del monitor de 4 de diciembre de 2026 prevé un historial de muestras de 1 y 24 horas, un percentil 95 por ruta y promedios de cinco minutos. En el código revisado no existe ni el historial de muestras ni el cálculo de percentiles en el servidor. El monitor muestra el promedio desde el arranque y la última respuesta. Las cifras de percentil 95 disponibles provienen de la herramienta de prueba de carga, no del monitor.

### 3.3 Optimización de recursos gráficos y miniaturas

**Fotos de insumos, al subirlas:**

- El lado mayor se limita a 2400 píxeles. El formato original se conserva (JPEG o WebP con calidad 90, PNG sin pérdida). El formato AVIF solo se recodifica si es de mayor tamaño de lo necesario.
- Se aplica la orientación indicada por los metadatos de la fotografía.
- El archivo se reemplaza solo si la nueva versión ahorra al menos 20 % del tamaño. Así no se degrada una imagen que ya está comprimida.
- Se genera una miniatura WebP de 128 píxeles en una subcarpeta destinada a listas y tablas.

**Imágenes de la base de conocimiento.** Se limitan a 1600 píxeles de lado mayor. Los archivos GIF no se procesan para conservar la animación.

**Videos de evidencias.** Se convierten a MP4 con códec H.264 y audio AAC de 96 kbit/s. El lado mayor se limita a 1280 píxeles, se elimina la metadata y se activa la reproducción progresiva. Se genera además un fotograma de portada a medio segundo, de 480 píxeles de ancho. Si la conversión falla o tarda más de 150 segundos, se conserva el original.

**H-9. Conversión de video dentro de la petición de subida.** La conversión se ejecuta en el mismo flujo de la petición que recibe el archivo. El usuario espera la conversión completa antes de recibir respuesta, y en el peor caso eso puede durar 150 segundos. Se recomienda procesar el video en segundo plano y responder de inmediato, con el estado del archivo marcado como pendiente.

**H-1 (continuación).** El encabezado del script de optimización de imágenes indica que las fotos de insumos se limitan a 1200 píxeles. El script usa el valor por omisión de 2400 píxeles. Además, el comentario junto al middleware de compresión del servidor menciona gzip y brotli, pero el código solo usa gzip y deflate.

**Herramienta de optimización de archivos existentes.** Procesa las fotos de insumos y las imágenes fijas de la interfaz. El fondo de acceso se limita a 2560 píxeles en WebP con calidad 92, y los logotipos a 600 píxeles en PNG sin pérdida. Antes de ejecutarla se debe hacer una copia de respaldo de los originales, porque la herramienta reemplaza los archivos en su lugar.

### 3.4 Indicadores de rendimiento bajo concurrencia

Los indicadores siguientes provienen de un registro fechado el 19 de noviembre de 2026 (**registro**). No se volvieron a medir para este documento. La prueba fue de solo lectura, se realizó en el servidor de la oficina con la herramienta de prueba de carga del repositorio y usó cuentas activas existentes.

| Medición | Resultado registrado |
|---|---|
| Primera carga de la aplicación en desarrollo | 119 archivos, 11,4 MB |
| Primera carga de la aplicación en producción | 6 archivos, 0,13 MB comprimidos |
| Visitas siguientes en producción | Solo el documento raíz (1,6 KB); el resto queda en caché del navegador |
| API con 20 usuarios simultáneos sin pausa | 636 peticiones por segundo; mediana de 25 ms; percentil 95 de 81 ms; 0 errores |
| API con 200 usuarios simultáneos sin pausa | Cerca de 730 peticiones por segundo; mediana de 219 ms; 0 errores |
| Respuesta individual de cada ruta de la API | Entre 2 y 9 ms |
| Fondo de la pantalla de acceso | De 5,2 MB a 328 KB |
| Fotos de insumos (124 archivos) | De 11,8 MB a 5,9 MB |
| Descarga de fotos en la vista de inventario | De 11,8 MB a 0,21 MB con miniaturas |
| Icono de la pestaña y logotipo | De 264 KB a 12 KB, y de 187 KB a 25 KB |
| Calidad de la compresión de imágenes | Relación señal-ruido mediana de 44 dB, sin diferencias visuales al 100 % en la revisión |

**Criterios de interpretación.**

- La prueba es un escenario de saturación. Un usuario real hace una petición cada varios segundos, no sin pausa. Los 200 usuarios sin pausa no representan el uso normal, pero sí muestran la capacidad de respaldo del servidor.
- La prueba solo ejecuta lecturas. No mide escrituras, subida de archivos ni conexiones de Socket.IO.
- Los datos no incluyen una medición del servidor de base de datos bajo la misma carga.
- La herramienta puede repetirse con el sistema encendido. Si la base de datos no tiene las migraciones completas, la prueba mide respuestas de error y no el rendimiento real (ver H-10).

---

## 4. Respaldos, recuperación y continuidad operativa

### 4.1 Diseño lógico del respaldo

El respaldo consta de dos componentes que deben tomarse en la misma operación:

1. **Volcado lógico de la base de datos.** Se genera con una transacción única de lectura consistente. Con motor InnoDB, esta opción no bloquea las escrituras durante el volcado. La versión para Windows incluye rutinas, disparadores y eventos programados. La versión para Linux incluye rutinas y disparadores, pero no eventos (H-10).
2. **Copia del almacenamiento de archivos.** Incluye las evidencias de tickets, las fotos de insumos, los manuales, los archivos de la base de conocimiento y las fotos de perfil.

Ambos componentes se copian en una carpeta con marca de fecha y hora. Las credenciales de la base no se pasan como argumentos de línea de comandos. En Windows se escriben en un archivo temporal que se elimina en un bloque de limpieza. En Linux se escriben en un archivo temporal con permisos restringidos, que se elimina al terminar.

**Limitaciones del diseño.**

- El volcado y la copia de archivos no son atómicos entre sí. Si se suben archivos mientras corre el respaldo, la base y el almacenamiento pueden reflejar momentos distintos.
- La carpeta de respaldos está dentro de la carpeta del proyecto por omisión. El control de acceso depende entonces de los permisos del equipo. Se recomienda una ubicación fuera del árbol del proyecto.
- Las copias contienen datos personales: la base de datos, las fotos de perfil y las evidencias. Deben tratarse con el mismo nivel de protección que los datos originales.
- Existe una copia externa opcional en una segunda ubicación, cuya ruta se indica en un archivo local excluido del control de versiones.

### 4.2 Verificación de integridad antes de aceptar una copia

| Componente | Verificación actual | Limitación |
|---|---|---|
| Volcado en Windows | El archivo debe pesar al menos 1 KB y contener al menos una sentencia de creación de tabla. Si no se cumple, la operación falla. | No se calcula suma de verificación. No se compara el número de tablas con el esperado. No se prueba la restauración. |
| Volcado en Linux | Se verifica el código de salida de la canalización completa, de modo que un fallo del volcado no pasa desapercibido. | No hay verificación del contenido del archivo. |
| Copia de archivos | Se cuentan los archivos y su tamaño total (en Windows). | No hay suma de verificación ni comparación contra el origen. |

**H-10. Verificación insuficiente.** Ninguno de los componentes calcula sumas de verificación ni prueba una restauración. Se recomienda añadir un hash SHA-256 para cada archivo de la copia y una restauración periódica automatizada en una base de prueba.

### 4.3 Retención rotativa

- **Windows:** conserva 14 copias locales por omisión, parámetro configurable. Además, conserva las 4 copias más recientes en la ubicación externa, si está disponible. Si la ubicación externa no está conectada, el respaldo local se completa y se emite una advertencia.
- **Linux:** elimina las carpetas de respaldo con más de 14 días de antigüedad, según su fecha de modificación.

La retención es por cantidad o por antigüedad simple. No existe una retención mensual ni anual para conservar copias de largo plazo.

### 4.4 Restauración controlada

El diseño de la restauración en Windows sigue un principio de seguridad: por omisión, la copia se restaura en una base nueva con el sufijo `_restaurada`, y la base de producción no se toca. Reemplazar la base de producción exige un parámetro explícito y una confirmación escrita. Al reemplazar el almacenamiento, el contenido actual se mueve a una carpeta con marca de tiempo antes de copiar la versión restaurada.

**H-11. Defecto estructural en el script de restauración para Windows.** El análisis sintáctico del script no encuentra errores, pero el análisis de su estructura sí. El bloque que crea la base, carga el volcado y restaura los archivos está anidado dentro de un condicional que solo se ejecuta cuando el cliente de MySQL **no** se encuentra en la ruta de búsqueda del sistema. Si el cliente está disponible en esa ruta, el script termina sin restaurar nada y sin mostrar error. El archivo también contiene un marcador de texto sobrante al final. Este hallazgo se verificó por lectura y análisis del código, no por ejecución. Debe corregirse antes de dar por válida la restauración controlada. Hasta entonces, la restauración debe hacerse manualmente y verificarse en una base de prueba.

**Restauración en Linux.** El repositorio no incluye un script de restauración. El procedimiento es manual.

**Objetivos de recuperación.** No se han definido formalmente el objetivo de punto de recuperación ni el objetivo de tiempo de recuperación. Con periodicidad diaria, la pérdida potencial corresponde a las operaciones posteriores al último respaldo.

**Ejecución.** No se ejecutó ninguna restauración durante esta revisión.

### 4.5 Registro rotativo de errores y advertencias

El registro captura todas las llamadas a error y advertencia de la consola del servidor. Escribe un archivo diario con la fecha en el nombre, elimina los archivos con más de 30 días al arrancar y cada 24 horas, y nunca detiene el servidor si la escritura falla.

**Limitaciones.** No captura la salida informativa de la consola. No rota los archivos por tamaño, de modo que un día con muchos errores produce un archivo grande. Los registros no se incluyen en el control de versiones.

**Registros del periodo del 20 de noviembre al 5 de diciembre de 2026 (registro).** Los conteos son de líneas por archivo diario; no se reproduce el contenido de los mensajes.

| Fecha | Líneas | Errores | Advertencias | Observación |
|---|---|---|---|---|
| 20 nov | 15 | 1 | 4 | Excepción por conflicto de puerto al arrancar. |
| 21 nov | 12 | 1 | 1 | Excepción por conflicto de puerto al arrancar. |
| 23 nov | 4 | 0 | 4 | Indexación de manuales sin la columna requerida (H-10). |
| 24 nov | 12 | 2 | 0 | Excepción por conflicto de puerto al arrancar. |
| 27 nov | 4202 | 4202 | 0 | Consultas de inventario contra una base sin la vista requerida (H-10). |
| 30 nov | 3 | 3 | 0 | Consulta de movimientos contra una base sin la columna requerida (H-10). |
| 3 dic | 11 | 1 | 0 | Excepción por conflicto de puerto al arrancar. |
| 4 dic | 11 | 10 | 1 | Diez intentos fallidos de conexión a la base al arrancar, en el mismo arranque en que la dirección de escucha no existía (H-2). |
| 5 dic | 2 | 0 | 2 | Indexación de manuales sin la columna requerida (H-10). |

### 4.6 Continuidad operativa

- **Reinicio automático.** La configuración de despliegue del repositorio prevé un reinicio automático ante fallo. Los detalles de la plataforma se omiten en este documento.
- **Verificación de disponibilidad.** Existe un endpoint público de disponibilidad que responde con un estado fijo. La configuración de despliegue del repositorio lo declara como verificación de salud.
- **Estado de los servicios.** El monitor administrativo muestra el estado de la base, del correo, del proveedor externo de acceso, de los sockets y del almacenamiento. Cada servicio tiene un estado de operación normal, desactivado o con error, y su latencia. El registro de eventos de estado solo se escribe cuando el estado cambia.
- **Límite de la continuidad.** No hay notificaciones externas de caída del servicio. Las alertas de estado solo se ven dentro del monitor, y el monitor solo se consulta mientras un administrador tiene la aplicación abierta.

---

## 5. Aseguramiento de calidad, pruebas, migraciones y política de baja lógica

### 5.1 Pruebas automatizadas

**Pruebas del servidor (ejecutado).** Se ejecutaron 187 pruebas en 32 suites distribuidas en 29 archivos. Todas se aprobaron, sin fallos ni pruebas omitidas. La ejecución duró alrededor de 65 segundos. Las suites se ejecutan en secuencia para evitar interferencias entre bases de prueba.

**Aislamiento de la base de prueba.** El auxiliar de pruebas aplica las siguientes reglas:

- Fuerza un nombre de base que termine en `_test` y se niega a continuar si el nombre no cumple esa regla.
- Fuerza el modo de prueba y vacía la lista de dominios corporativos para que las pruebas usen dominios ficticios.
- Redirige las evidencias a una carpeta temporal, nunca al almacenamiento real.
- Reconstruye la base de prueba desde el esquema de referencia en cada archivo de prueba y carga datos mínimos con stock conocido.
- Registra un socket falso para que los controladores emitan eventos sin conexión real.

**Límite del aislamiento.** La separación se logra por nombre de base dentro del mismo servidor de base de datos. Las pruebas usan las mismas credenciales de la configuración local. En la integración continua, en cambio, existe un servicio de base de datos dedicado y desechable.

**Pruebas del cliente (ejecutado).** Se ejecutaron 44 pruebas en 11 archivos, todas aprobadas. Usan el marco de pruebas Vitest con Testing Library y un entorno de DOM simulado. Son pruebas de componentes y de utilidades, no de recorrido en un navegador real.

**Pruebas en navegador real (no ejecutadas).** El repositorio incluye scripts que controlan un navegador Chromium instalado en el equipo, contra un servidor en ejecución. Recorren las pantallas en modo de solo lectura, capturan una imagen de cada una, detectan errores de JavaScript y revisan la pantalla de error de la aplicación. Otro script revisa la aplicación en tamaño de teléfono. Estas pruebas no se ejecutaron durante esta revisión y no forman parte de la integración continua.

**Cobertura.** No se mide la cobertura de código. El proyecto no tiene una herramienta de cobertura configurada.

### 5.2 Revisión estática

La revisión estática usa ESLint con configuración plana, las reglas recomendadas de JavaScript y las reglas de React y de hooks de React. Cubre el servidor, el código fuente del cliente y los archivos de configuración.

**Ejecución (ejecutado).** Resultado: 0 errores y 6 advertencias. Las advertencias son variables declaradas y no usadas en cinco archivos del cliente y en un script de medición. Los errores interrumpen la integración continua y las advertencias no.

El proyecto incluye además una herramienta de detección de código sin uso como dependencia de desarrollo, pero no tiene un script asociado ni se ejecuta en la integración continua. No hay herramienta de análisis de seguridad estático configurada.

### 5.3 Integración continua

El flujo de integración continua se ejecuta en cada subida a la rama principal y en cada solicitud de cambio. Sus pasos son:

1. Instalación de dependencias.
2. Revisión estática. Un error la interrumpe.
3. Pruebas del servidor, con un servicio de MySQL 8.0 dedicado.
4. Pruebas del cliente.
5. Compilación de la interfaz.

Durante esta revisión, los pasos 2, 3 y 4 se ejecutaron localmente con los resultados de la sección 5.1 y 5.2. El paso 5 no se ejecutó en esta revisión.

**H-12. Credenciales en el flujo de integración continua.** El flujo define en texto plano las credenciales y un secreto de prueba del servicio de base de datos. Aunque son valores de un servicio efímero, se recomienda moverlos a los secretos del proveedor de integración continua.

**H-1 (cierre).** Los comentarios desactualizados identificados en este documento son: el de la inicialización del pool (sección 1.2), el del encabezado de trabajos programados (sección 1.6), el del script de optimización de imágenes (sección 3.3) y el del middleware de compresión (sección 3.3).

### 5.4 Migraciones

- **Organización.** Hay 15 migraciones incrementales, numeradas del 001 al 015. La mayoría de las cabeceras indica que la migración se aplica una sola vez; las de 010, 011 y 012 no lo indican.
- **Herramienta de aplicación.** Ejecuta las sentencias en orden, interpreta el delimitador de disparadores y se detiene en el primer error, indicando cuál fue. No guarda registro de las migraciones aplicadas (H-10).
- **Ensayo.** Existe una herramienta que copia la base con datos reales a una base de nombre `_test`, distinta de la real. La migración puede aplicarse sobre esa copia antes de la base de producción. La práctica recomendada es ensayar cada migración en la copia antes de aplicarla; la herramienta la soporta, pero no la impone.
- **Reversión.** Las migraciones son de avance y no incluyen sentencias de reversión. Tres de ellas (006, 007 y 013) eliminan objetos de esquema, así que la reversión depende de la copia previa.

**H-10 (continuación). Migraciones sin registro de versiones.** La herramienta de migración no guarda un registro de qué migraciones se aplicaron a cada base, ni calcula sumas de verificación. Verificar el estado de una base depende de consultas manuales. Los registros muestran que este vacío tuvo consecuencias: en el periodo revisado, cuatro episodios de error corresponden a consultas contra bases que no tenían una migración aplicada.

- 23 y 5 de diciembre: columna `contenido_texto` de la migración 015 ausente en la base usada en ese momento.
- 27 de noviembre: vista `v_salida_interna` de la migración 007 ausente en una base de prueba.
- 30 de noviembre: columna `uso` de la migración 011 ausente.

Durante esta revisión se comprobó con una consulta de solo lectura que la base configurada actualmente tiene la columna, la vista y la tabla de la base de conocimiento. Los errores corresponden, por tanto, a arranques anteriores contra bases distintas o incompletas.

### 5.5 Política de baja lógica de empleados

**Definición operativa.** La acción "Eliminar" de la gestión de personal aplica un borrado lógico si el empleado tiene tickets o solicitudes de insumos. Solo aplica un borrado físico si el empleado no tiene registros operativos.

**Efectos del borrado lógico.**

- El registro se conserva con su historial. Se marca como eliminado, pasa al estado Inactivo y se registran la fecha y el administrador que realizó la acción.
- Se incrementa la versión de sesión, lo que invalida los tokens vigentes, y se cierran sus sesiones abiertas.
- La fotografía de perfil se conserva. El borrado de la fotografía solo ocurre en el borrado físico.

**Salvaguardas.**

- Nadie puede eliminar su propia cuenta.
- No se puede eliminar al último administrador activo.
- Un empleado ya eliminado responde como no encontrado.
- Si, entre el conteo de registros y el borrado físico, alguien crea un registro que impide el borrado, la violación de integridad se resuelve pasando al borrado lógico.

**Fundamento en las restricciones referenciales del esquema.**

| Regla | Relaciones | Efecto |
|---|---|---|
| `RESTRICT` | Tickets como solicitante o técnico; historial de tickets; solicitudes de insumos; responsable y solicitante de salidas de insumos | Impide el borrado físico y protege la trazabilidad operativa. |
| `SET NULL` | Autoría de catálogos y registros de auditoría: artículos de conocimiento, manuales, evidencias, movimientos de inventario, cambios y anulaciones de salidas, observaciones de solicitudes y el administrador que eliminó | El registro permanece, sin autor. |
| `CASCADE` | Historial de accesos y votos de utilidad de artículos | Son datos dependientes del empleado y se eliminan con él en el borrado físico. |

**H-13. Conservación indefinida de datos personales.** El borrado lógico conserva indefinidamente los datos del empleado, incluida la fotografía. No existe un plazo de retención ni un procedimiento de anonimización definido. Además, el comentario de la migración 002 indica que "Eliminar" en Personal no borra la fila, pero el código actual realiza un borrado físico cuando no hay registros operativos. El comentario de la migración está desactualizado. Se requiere una decisión institucional sobre el plazo de conservación y sobre si la fotografía debe eliminarse en la baja lógica.

**Coherencia con la depuración de accesos.** El historial de accesos se depura a los 90 días, incluido el de los empleados dados de baja lógica. Esto es coherente con la conservación de la operación, pero debe documentarse como parte de la política.

### 5.6 Monitoreo de salud del servicio

| Punto de consulta | Acceso | Información |
|---|---|---|
| Estado del sistema | Solo administradores | Estado y latencia de los servicios; métricas HTTP desde el arranque; sockets por rol y salas; eventos recientes (máximo 50); estado del almacenamiento; y datos del equipo, como nombre, sistema operativo, versión de Node y direcciones de red. |
| Salud del proceso | Cualquier empleado autenticado | Estado, tiempo activo, memoria del proceso y conexiones del pool. |
| Disponibilidad | Público | Estado fijo, sin datos internos. |

**H-14. Salud del proceso visible para cualquier empleado.** El punto de salud del proceso requiere sesión, pero no exige rol de administrador, y expone el estado del pool y la memoria del proceso. Se recomienda restringirlo a administradores. Este hallazgo coincide con la excepción C5 del contrato de API.

**Límites del monitoreo.**

- La telemetría vive en memoria y se reinicia con el proceso. No hay historial persistente.
- La verificación de la cuenta de correo tiene una caché de 60 segundos para no consultar al proveedor en cada visita.
- El monitor refleja el estado del proceso actual. No envía alertas externas (H-15).

**H-15. Ausencia de alertas externas.** Las caídas del servicio solo se perciben dentro del monitor. No existe notificación por correo, mensajería ni otro canal externo cuando el servicio cae, ni un registro persistente de la disponibilidad histórica.

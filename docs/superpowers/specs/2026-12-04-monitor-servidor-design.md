# Monitor del servidor — diseño

Fecha: 2026-12-04 · Estado: propuesta para aprobar

## Intención

El administrador necesita ver, en una sola página, cómo está **la PC donde corre el HelpDesk** con todo el
detalle: equipo, base de datos, proceso Node, tráfico, archivos, respaldos, red, seguridad y **quién está
conectado y desde qué IP**, con historial para ver tendencias y no solo una foto del momento.

El diseño debe sentirse parte del sistema (barra negra con el logo, naranja #F47920 solo en lo importante,
tarjetas y rótulos iguales al resto de la app) y no como una plantilla genérica.

Referencia visual aprobada: `.superpowers/brainstorm/322-1796445191/content/monitor-completo-v2.html`
(mezcla de "consola de operaciones" + "ficha técnica").

## Metas

1. Ver de un vistazo si algo está mal (semáforo de servicios + "Requiere atención").
2. Ver el detalle de cada capa del servidor, con historial de 1 h y 24 h.
3. Ver quién está conectado ahora: nombre, rol, departamento, IP, navegador/sistema, desde cuándo, última actividad, pestañas.
4. Ver los accesos del día y los intentos fallidos con su IP.
5. Mantener un resumen compacto de la operación del HelpDesk (tickets, SLA, solicitudes) con enlace a tickets.

## Fuera de alcance

- Avisos por correo o push cuando algo falla.
- Acciones sobre el servidor (reiniciar, cerrar sesiones, bloquear IPs).
- Guardar el historial en la base: vive en memoria y **se pierde al reiniciar el servidor** (decisión tomada).
- Monitorear varios servidores.
- Tráfico de red en MB/s: Node no lo da en Windows sin herramientas externas. Se quita del boceto.
- Contar reinicios del proceso: se muestra la hora de arranque en su lugar.

## Lo que haría que fracase aunque funcione

- Que se vea como un tablero genérico de IA (todo igual de grande y de colorido).
- Que el monitor cargue al servidor: cada consulta cara se guarda en caché y la página no debe sumar más de ~1 % de CPU.
- Que un usuario que no es admin vea IPs, correos o datos del servidor.

## Enfoques considerados

**Alcance:** A) solo rediseño, B) rediseño + datos nuevos, **C) B + historial (elegido)**. A deja huecos
importantes (respaldos, MySQL, tendencia); C es el único que permite ver tendencias.

**Dirección visual:** A) consola oscura, B) ficha técnica, C) mapa del servidor. **Elegido: mezcla de A y B**
con el diseño del sistema. El semáforo y la bitácora fija vienen de A; las secciones por capa con historial
vienen de B. C se descartó porque el diagrama ocupa mucho espacio para poca información.

**Historial:** en memoria (elegido) contra tabla en MySQL. En memoria no toca la base ni necesita limpieza;
el costo aceptado es perderlo al reiniciar.

## Diseño de la página (de arriba abajo)

1. **Barra negra** (igual a la del sistema): logo blanco, "Monitor del servidor", nombre de equipo · IP:puerto ·
   sistema · CPU · RAM, pastilla de estado general (Operativo / Con avisos / Crítico), reloj, intervalo
   (manual, 10, 30, 60 s), actualizar, exportar (JSON y CSV), modo oscuro, pantalla completa, botón "Panel".
2. **Semáforo**: 8 servicios en una franja (MySQL, API Node, Tiempo real, Correo, Zoho, Storage, Respaldo, HTTPS),
   cada uno con icono, barra de color arriba y su dato clave.
3. **Columna principal**:
   - **Actividad del servidor**: gráfica de área de peticiones/min, línea de tiempo p95 y barras de errores;
     selector 1 h / 24 h; debajo: peticiones hoy, pico, tiempo medio y p95, errores 4xx/5xx.
   - **Equipo**: CPU con historial, uso por núcleo, RAM con historial, cada disco (sistema y el del HelpDesk) con espacio libre.
   - **Conectados ahora**: tabla (ver Metas 3) con mini-gráfica de personas en línea en 24 h; muestra 10 y "ver todos".
   - **Accesos de hoy** (barras por hora + intentos fallidos con IP) y **Rutas de la API** (más usadas / más lentas).
   - **MySQL**, **Proceso Node** y **Archivos y respaldos** en tres tarjetas, cada una con su mini-gráfica.
   - **Operación del HelpDesk** compacta con botón "Ver tickets".
4. **Lateral fijo**: **Requiere atención** (problemas en una frase, el más grave primero), **Red y seguridad**, **Bitácora** con filtros.

Responsivo: en teléfono todo en una columna; las tablas se desplazan de lado. Modo oscuro con los tokens de
`theme-tokens.js`; la barra negra no cambia. Iconos de `lucide-react`. Gráficas en SVG propio (la app no tiene
librería de gráficas y no se agrega ninguna).

## Datos nuevos en el servidor

| Dato | De dónde sale |
|---|---|
| Historial 1 h / 24 h (CPU, RAM, heap/RSS, retraso del event loop, peticiones/min, p95, errores, personas en línea, latencia MySQL, consultas/s) | Muestreo cada 60 s en un arreglo circular en memoria (1 440 muestras). Para 24 h se envían promedios de 5 min (288 puntos). |
| Uso por núcleo, modelo y velocidad de CPU | `os.cpus()` comparando dos lecturas. |
| Discos | `fs.statfs` sobre la unidad del sistema y la del proyecto. |
| Retraso del event loop | `perf_hooks.monitorEventLoopDelay`. |
| Conectados ahora | Sockets de Socket.IO agrupados por empleado: IP del handshake, navegador y sistema leídos del user-agent (con una expresión simple, sin dependencia), hora de conexión y número de pestañas. Nombre, rol y departamento en una sola consulta. |
| Última actividad | `requireAuth` anota en un mapa en memoria la hora e IP de la última petición de cada empleado. |
| Accesos de hoy por hora | `historial_acceso` agrupado por hora de hoy. |
| IP de cada inicio de sesión | Migración `015_acceso_ip.sql`: columna `ip VARCHAR(45) NULL` en `historial_acceso`; se llena en login normal y con Zoho. |
| Intentos fallidos | Telemetría en memoria al responder 401 en login: IP, correo enmascarado (`l•••@dominio`), hora y número de intentos. Últimos 50. |
| Bloqueos 429 e IPs distintas hoy | Contadores en telemetría (el conjunto de IPs se reinicia cada día y tiene tope de 5 000). |
| Rutas de la API | Por ruta normalizada (`req.baseUrl + req.route.path`, ej. `/api/tickets/:id_ticket`): llamadas, errores y p95 con las últimas 200 duraciones. Tope de 200 rutas. |
| MySQL | `VERSION()`, `SHOW GLOBAL STATUS` (Uptime, Threads_connected, Slow_queries, Questions), `max_connections`, las 5 tablas más pesadas. Caché de 60 s. |
| Respaldos | Carpeta más reciente `respaldo_*` en `Backups/` (o `BACKUP_DIR` si está definido): fecha y peso (peso en caché de 10 min) y si está en el mismo disco que los datos. |
| Archivos | Desglose de `storage/` por carpeta (evidencias, manuales, insumos, perfiles) y tamaño de `logs/`. |
| HTTPS | Si `APP_URL` empieza con `https://`. |

**"Requiere atención"** se calcula en el servidor (un solo lugar con las reglas) y el frontend solo lo pinta:
servicio con error; respaldo de hace más de 48 h o en el mismo disco; disco ≥ 85 % (aviso) o ≥ 90 % (crítico);
RAM ≥ 90 %; correo > 500 ms; 3 o más fallidos desde una misma IP en 15 min; errores 5xx en la última hora;
retraso del event loop > 100 ms. El estado general de la barra sale de la peor alerta.

**Endpoints** (todos ya protegidos con `requireAuth` + `requireAdmin`):
- `GET /api/monitor/sistema` — se amplía con lo anterior (sin las series). Se consulta según el intervalo.
- `GET /api/monitor/historial?rango=1h|24h` — nuevo, solo las series. Se consulta cada 60 s.
- Se mantienen `GET /api/tickets/monitor` y `GET /api/solicitudes/pendientes` para la parte de operación.

## Restricciones

- Solo administradores. Las IPs y los correos nunca salen en el CSV ni en el JSON exportados sin la sesión de un admin.
- Detrás de Caddy, la IP real viene en `X-Forwarded-For` y Express ya confía en el proxy (`trust proxy`); para Socket.IO
  se usa la misma regla (el primer valor de la cabecera solo si la conexión llega desde loopback).
- Memoria acotada: todos los arreglos y mapas tienen un tope.
- Sin dependencias nuevas.
- Se respeta la escala tipográfica `FS` y el componente `Card` del sistema.

## Pruebas

Pruebas con `node:test` (como las demás del servidor) para la lógica nueva con riesgo:
arreglo circular y promedios de 5 min, p95 por ruta, lectura de navegador y sistema del user-agent,
enmascarado del correo y las reglas de "Requiere atención". Verificación visual en escritorio, teléfono,
modo claro y oscuro.

## Decisiones que tomé yo (revísalas)

- Historial de 24 h con promedios de 5 min; 1 h con muestras de 1 min.
- Umbrales de "Requiere atención" listados arriba (respaldo atrasado = más de 48 h).
- La tabla de conectados muestra 10 y un "ver todos" que la expande en la misma página.
- La IP en `historial_acceso` se agrega con migración (para tener historial de IPs, no solo en vivo).
- Se reemplazan los componentes actuales de `components/Monitor/` por los nuevos; la ruta `/admin/monitor` no cambia.

## Queda a criterio de quien lo construya

Anchos exactos de columnas, cortes de breakpoint, colores de cada serie dentro de la paleta del sistema y textos finales de cada alerta.

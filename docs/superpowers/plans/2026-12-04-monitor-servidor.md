# Monitor del servidor — plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Convertir `/admin/monitor` en el monitor completo del servidor del HelpDesk (equipo, MySQL, Node, tráfico, conectados con IP, accesos, rutas, archivos, respaldos, seguridad) con historial de 1 h / 24 h y el diseño aprobado.

**Architecture:** El servidor junta datos nuevos en memoria (telemetría por petición, muestreo cada 60 s en un arreglo circular) y los entrega en `GET /api/monitor/sistema` (foto actual + alertas calculadas) y en el nuevo `GET /api/monitor/historial` (series). El frontend reemplaza los componentes de `client/src/components/Monitor/` por los del boceto v2, con gráficas SVG propias.

**Tech Stack:** Node 22 + Express 5 + mysql2 + Socket.IO (servidor, pruebas con `node:test`); React 18 + lucide-react (cliente, pruebas con vitest).

**Spec:** `docs/superpowers/specs/2026-12-04-monitor-servidor-design.md` · Boceto: `.superpowers/brainstorm/322-1796445191/content/monitor-completo-v2.html`

## Global Constraints

- Sin dependencias nuevas (ni servidor ni cliente).
- Solo administradores: todo pasa por `requireAuth` + `requireAdmin` (ya están en `server/routes/monitor-routes.js`).
- Toda estructura en memoria tiene tope: historial 1 440 muestras; rutas 200 (últimas 200 duraciones cada una); fallidos 50; IPs del día 5 000; actividad por empleado 5 000.
- Historial: 1 h = 60 muestras de 1 min; 24 h = promedios de 5 min (288 puntos). Se pierde al reiniciar (aceptado).
- Umbrales de "Requiere atención": respaldo > 48 h o en el mismo disco; disco ≥ 85 % aviso / ≥ 90 % crítico; RAM ≥ 90 % aviso; correo > 500 ms aviso; ≥ 3 fallidos de la misma IP en 15 min aviso; 5xx en la última hora aviso; event loop > 100 ms aviso; servicio en error crítico.
- Correo en fallidos siempre enmascarado: `l•••@dominio.com`.
- Diseño: barra negra `#0B0B0B` con `/assets/img/logo blanco.png`; acento `T.orange` (#F47920) solo en lo importante; `Card`/`Card.Header` del sistema; escala `FS` de `utils/tipografia.js`; iconos `lucide-react`; tokens de `theme-tokens.js` para claro/oscuro.
- Textos de la interfaz en español.
- Commits sin líneas de coautoría (preferencia del usuario). Git en esta carpeta exige: `G="git -c safe.directory=D:/PrecisionTrucks_HelpDesk"`.
- Pruebas con base de datos requieren MySQL de prueba en el puerto 3307 (`npm run test:server`); las pruebas puras corren solas con `node --test tests/<archivo>`.

## Review Focus

1. **Recién arrancado:** con 0 o 1 muestras de historial, las gráficas muestran "Reuniendo datos…" y no se rompen; `promediar([])` → `[]`. (Tareas 2 y 8)
2. **IP con prefijo IPv6 o detrás de Caddy:** `::ffff:192.168.31.40` se muestra `192.168.31.40`; `X-Forwarded-For` solo se usa si la conexión viene de loopback. (Tarea 3)
3. **Sin carpeta de respaldos o vacía:** el respaldo queda `estado: "sin_respaldo"` y genera alerta crítica "No hay respaldos", sin lanzar. (Tareas 5 y 6)
4. **Una persona con varias pestañas o dos equipos:** aparece una sola fila, con `pestanas` = número de sockets y todas sus IPs distintas. (Tarea 3)
5. **Rutas inexistentes (404 a direcciones al azar):** se agrupan en `"(sin ruta)"` y no inflan el mapa de rutas. (Tarea 1)

---

### Task 1: Telemetría por petición, seguridad y actividad

**Files:**
- Modify: `server/services/telemetria.js`
- Modify: `server/server.js` (middleware de telemetría, ~línea 290)
- Modify: `server/middlewares/auth-middleware.js` (`requireAuth`)
- Modify: `server/controllers/auth-controller.js` (dos respuestas 401 de `login`)
- Test: `server/tests/telemetria.test.js` (nuevo, sin BD)

**Interfaces:**
- Produces (todas en `telemetria.js`):
  - `registrarPeticion(status: number, ms: number, extra?: { ruta?: string, ip?: string })` — firma ampliada; sigue funcionando sin `extra`.
  - `percentil(valores: number[], p: number): number|null`
  - `metricasRutas(orden: "uso"|"lentas", limite = 10): { ruta, llamadas, errores, p95_ms }[]`
  - `tomarMinuto(): { peticiones: number, errores: number, p95_ms: number|null }` — devuelve lo acumulado desde la llamada anterior y lo reinicia.
  - `enmascararCorreo(email: string): string`
  - `registrarLoginFallido(ip: string, email: string)` / `loginsFallidos(): { hoy: number, recientes: { ip, correo, hora, intentos }[] }` — agrupa por ip+correo; `hora` = último intento ISO.
  - `fallidosPorIp(ventanaMs = 15*60*1000, ahora = Date.now()): Map<ip, number>`
  - `metricasSeguridad(): { bloqueos_429_hoy: number, ips_distintas_hoy: number }`
  - `registrarActividad(id_empleado: number, ip: string)` / `actividadDe(id_empleado): { ts: number, ip: string }|null`
  - `metricasHttp()` agrega `peticiones_hoy` y `pico_min: { valor, hora }`.
  - `_reiniciarTelemetria()` solo para pruebas.

- [ ] **Step 1: Crear la rama**

```bash
G="git -c safe.directory=D:/PrecisionTrucks_HelpDesk"; cd D:/PrecisionTrucks_HelpDesk
$G checkout -b feature/monitor-servidor
$G add docs/superpowers .gitignore   # el spec y este plan; agregar ".superpowers/" a .gitignore antes
```

- [ ] **Step 2: Escribir las pruebas que fallan** en `server/tests/telemetria.test.js` (importa `../services/telemetria.js`, llama `_reiniciarTelemetria()` en `beforeEach`):

```js
test("percentil 95 de 1..100 es 95; vacío es null", () => {
  assert.equal(percentil(Array.from({ length: 100 }, (_, i) => i + 1), 95), 95);
  assert.equal(percentil([], 95), null);
});
test("rutas: cuenta llamadas, errores y p95; 404 sin ruta va a '(sin ruta)'", () => {
  for (let i = 0; i < 10; i++) registrarPeticion(200, 10 + i, { ruta: "GET /api/tickets/:id_ticket", ip: "1.1.1.1" });
  registrarPeticion(500, 900, { ruta: "GET /api/tickets/:id_ticket" });
  registrarPeticion(404, 2, { ip: "2.2.2.2" });
  const [r] = metricasRutas("uso");
  assert.deepEqual([r.ruta, r.llamadas, r.errores], ["GET /api/tickets/:id_ticket", 11, 1]);
  assert.ok(metricasRutas("uso").some(x => x.ruta === "(sin ruta)"));
  assert.equal(metricasRutas("lentas")[0].ruta, "GET /api/tickets/:id_ticket");
});
test("no guarda más de 200 rutas", () => {
  for (let i = 0; i < 250; i++) registrarPeticion(200, 1, { ruta: `GET /r${i}` });
  assert.ok(metricasRutas("uso", 1000).length <= 200);
});
test("tomarMinuto devuelve lo acumulado y reinicia", () => {
  registrarPeticion(200, 10); registrarPeticion(503, 30);
  assert.deepEqual(tomarMinuto(), { peticiones: 2, errores: 1, p95_ms: 30 });
  assert.deepEqual(tomarMinuto(), { peticiones: 0, errores: 0, p95_ms: null });
});
test("429 e IPs distintas del día", () => {
  registrarPeticion(429, 1, { ip: "9.9.9.9" }); registrarPeticion(200, 1, { ip: "9.9.9.9" }); registrarPeticion(200, 1, { ip: "8.8.8.8" });
  assert.deepEqual(metricasSeguridad(), { bloqueos_429_hoy: 1, ips_distintas_hoy: 2 });
});
test("correo enmascarado", () => {
  assert.equal(enmascararCorreo("laura.rios@precisiontrucks.mx"), "l•••@precisiontrucks.mx");
  assert.equal(enmascararCorreo("sin-arroba"), "•••");
});
test("fallidos: agrupa por ip+correo y cuenta por IP en 15 min", () => {
  for (let i = 0; i < 3; i++) registrarLoginFallido("192.168.31.91", "laura@x.mx");
  const f = loginsFallidos();
  assert.equal(f.hoy, 3);
  assert.deepEqual([f.recientes[0].ip, f.recientes[0].correo, f.recientes[0].intentos], ["192.168.31.91", "l•••@x.mx", 3]);
  assert.equal(fallidosPorIp().get("192.168.31.91"), 3);
});
test("actividad por empleado", () => {
  registrarActividad(7, "192.168.31.57");
  assert.equal(actividadDe(7).ip, "192.168.31.57");
  assert.equal(actividadDe(8), null);
});
```

- [ ] **Step 3: Correr y ver que falla** — `cd server && node --test tests/telemetria.test.js` → FAIL (funciones no exportadas).

- [ ] **Step 4: Implementar en `telemetria.js`** las funciones de Interfaces. Detalles: `percentil` ordena una copia y toma el índice `Math.ceil(p/100*n)-1`; las rutas en un `Map` que no acepta claves nuevas al llegar a 200 (las nuevas van a `"(otras)"`); cada ruta guarda las últimas 200 duraciones; contadores del día con el `revisarDia…` existente (fecha local `en-CA`); `pico_min` se actualiza en `tomarMinuto`.

- [ ] **Step 5: Correr las pruebas** — mismo comando → PASS.

- [ ] **Step 6: Conectar:**
  - `server.js`: en el middleware `/api` pasar `{ ruta: req.route ? \`${req.method} ${req.baseUrl}${req.route.path}\` : undefined, ip: req.ip }` dentro de `res.on("finish")`.
  - `requireAuth`: tras validar, `registrarActividad(payload.id_empleado, req.ip)`.
  - `login` en `auth-controller.js`: antes de cada `return res.status(401)` llamar `registrarLoginFallido(req.ip, email)`.

- [ ] **Step 7: Verificar** — `npm run lint` sin errores nuevos; `node --test tests/telemetria.test.js` PASS.

- [ ] **Step 8: Commit** — `$G add server && $G commit -m "Monitor: telemetría por ruta, fallidos, 429, IPs y actividad"`

---

### Task 2: Historial con muestreo cada 60 s

**Files:**
- Create: `server/services/historial.js`
- Modify: `server/services/monitorService.js` (mover el cálculo de CPU a historial)
- Modify: `server/server.js` (iniciar muestreo en `listen`, junto a `iniciarWorkers`)
- Test: `server/tests/historial.test.js` (nuevo, sin BD)

**Interfaces:**
- Consumes: `tomarMinuto()` (Task 1); `contarEnLinea()` (Task 3: si aún no existe, el muestreo usa `() => 0` hasta entonces).
- Produces:
  - `crearHistorial(capacidad = 1440): { agregar(m), todas(): Muestra[] }` — arreglo circular, orden cronológico.
  - `promediar(muestras: Muestra[], cada = 5): Muestra[]` — promedia campos numéricos por bloques de `cada`, `t` = último del bloque, `null` se ignora.
  - `serie(rango: "1h"|"24h"): Muestra[]` — 1h: últimas 60; 24h: `promediar(todas, 5)`.
  - `leerCpu(): { total_pct: number|null, nucleos: number[] }` — compara con la lectura anterior por núcleo.
  - `ultimaMuestra(): Muestra|null`
  - `iniciarMuestreo(intervaloMs = 60000): () => void` (devuelve función para detener).
  - `Muestra = { t, cpu_pct, ram_pct, heap_mb, rss_mb, loop_ms, peticiones, errores, p95_ms, en_linea, mysql_ms, consultas_s }`

- [ ] **Step 1: Pruebas que fallan** en `historial.test.js`:

```js
test("circular: conserva solo las últimas N en orden", () => {
  const h = crearHistorial(3); [1, 2, 3, 4].forEach(t => h.agregar({ t }));
  assert.deepEqual(h.todas().map(m => m.t), [2, 3, 4]);
});
test("promediar por bloques de 5 ignorando null", () => {
  const m = Array.from({ length: 10 }, (_, i) => ({ t: i, cpu_pct: i < 5 ? 10 : 20, p95_ms: i === 0 ? null : 50 }));
  const r = promediar(m, 5);
  assert.deepEqual(r.map(x => [x.t, x.cpu_pct, x.p95_ms]), [[4, 10, 50], [9, 20, 50]]);
});
test("vacío y una sola muestra no fallan", () => {
  assert.deepEqual(promediar([], 5), []);
  assert.equal(promediar([{ t: 1, cpu_pct: 5 }], 5).length, 1);
});
test("leerCpu devuelve un porcentaje por núcleo", () => {
  leerCpu(); const c = leerCpu();
  assert.equal(c.nucleos.length, os.cpus().length);
});
```

- [ ] **Step 2: Correr** `node --test tests/historial.test.js` → FAIL.
- [ ] **Step 3: Implementar `historial.js`.** Event loop con `perf_hooks.monitorEventLoopDelay({ resolution: 20 })`: en cada muestra `loop_ms = Math.round(h.percentile(99)/1e6)` y `h.reset()`. `mysql_ms`: tiempo de `pool.query("SELECT 1")` (null si falla). `consultas_s`: delta de `SHOW GLOBAL STATUS LIKE 'Questions'` / segundos transcurridos. El `setInterval` usa `.unref()`. En `monitorService.js` borrar `muestraCpuActual`/`usoCpuPct` y usar `ultimaMuestra()?.cpu_pct` y `leerCpu` (una sola fuente; antes dos lectores se pisaban la muestra).
- [ ] **Step 4: Correr** → PASS. `npm run lint` limpio.
- [ ] **Step 5: Commit** — `"Monitor: historial en memoria con muestreo cada minuto"`

---

### Task 3: Conectados ahora (Socket.IO + actividad)

**Files:**
- Create: `server/utils/agente.js`
- Modify: `server/services/monitorService.js` (nueva `conectadosAhora()`, quitar la vieja `conectados()`)
- Test: `server/tests/conectados.test.js` (nuevo, sin BD)

**Interfaces:**
- Consumes: `actividadDe()` (Task 1).
- Produces:
  - `leerAgente(ua: string): { navegador: string, sistema: string, movil: boolean }` — p. ej. `"Chrome 131"`, `"Windows"`; desconocido → `"Otro"`.
  - `ipDeSocket(socket): string` — quita `::ffff:`; usa el primer valor de `x-forwarded-for` solo si `handshake.address` es loopback.
  - `agruparSockets(sockets: Iterable<{ data, handshake }>): { id_empleado, ips: string[], pestanas, desde, agente }[]` — `desde` = handshake.time más antiguo.
  - `contarEnLinea(): number` — empleados distintos con socket.
  - `conectadosAhora(): Promise<{ id_empleado, nombre, rol, departamento, sucursal, ips, agente, pestanas, desde, ultima_actividad }[]>` — una consulta para nombres; orden: admins primero y luego por `desde`.

- [ ] **Step 1: Pruebas que fallan:**

```js
test("agente Chrome en Windows y Safari en iPhone", () => {
  assert.deepEqual(leerAgente("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"),
    { navegador: "Chrome 131", sistema: "Windows", movil: false });
  assert.equal(leerAgente("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1").movil, true);
  assert.deepEqual(leerAgente(""), { navegador: "Otro", sistema: "Otro", movil: false });
});
test("Edge no se confunde con Chrome", () => {
  assert.equal(leerAgente("... Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0").navegador, "Edge 131");
});
test("IP: quita ::ffff: y solo confía en X-Forwarded-For desde loopback", () => {
  assert.equal(ipDeSocket({ handshake: { address: "::ffff:192.168.31.40", headers: {} } }), "192.168.31.40");
  assert.equal(ipDeSocket({ handshake: { address: "127.0.0.1", headers: { "x-forwarded-for": "192.168.31.57, 10.0.0.1" } } }), "192.168.31.57");
  assert.equal(ipDeSocket({ handshake: { address: "192.168.31.9", headers: { "x-forwarded-for": "1.2.3.4" } } }), "192.168.31.9");
});
test("una persona con 3 pestañas en 2 equipos es una fila", () => {
  const s = (id, ip, time) => ({ data: { usuario: { id_empleado: id } }, handshake: { address: ip, headers: { "user-agent": "" }, time } });
  const r = agruparSockets([s(1, "10.0.0.1", "2026-12-04T08:00:00Z"), s(1, "10.0.0.1", "2026-12-04T09:00:00Z"), s(1, "10.0.0.2", "2026-12-04T07:00:00Z"), s(2, "10.0.0.3", "2026-12-04T10:00:00Z")]);
  const p = r.find(x => x.id_empleado === 1);
  assert.deepEqual([r.length, p.pestanas, p.ips.sort(), p.desde], [2, 3, ["10.0.0.1", "10.0.0.2"], "2026-12-04T07:00:00Z"]);
});
```

- [ ] **Step 2: Correr** → FAIL. **Step 3: Implementar.** **Step 4: Correr** → PASS.
- [ ] **Step 5: Commit** — `"Monitor: conectados ahora con IP, equipo y pestañas"`

---

### Task 4: IP en el historial de accesos y accesos de hoy

**Files:**
- Create: `database/migraciones/015_acceso_ip.sql`
- Modify: `database/schema.sql` (columna en `historial_acceso`)
- Modify: `server/services/empleado.js` (`registrarEntrada`)
- Modify: `server/controllers/auth-controller.js:139`, `server/controllers/zoho-controller.js:220`
- Modify: `server/services/monitorService.js` (nueva `accesosHoy()`)
- Test: `server/tests/accesos-ip.test.js` (nuevo, con BD)

**Interfaces:**
- Produces: `Empleado.registrarEntrada(id_empleado: number, ip?: string|null): Promise<number>`; `accesosHoy(): Promise<{ total: number, por_hora: number[] /* 24 */ }>`.

- [ ] **Step 1: Migración** (mismo encabezado que 014):

```sql
-- 015_acceso_ip.sql — IP desde la que se inició cada sesión (IPv4 o IPv6).
ALTER TABLE `historial_acceso` ADD COLUMN `ip` VARCHAR(45) DEFAULT NULL;
```

  y `` `ip` varchar(45) DEFAULT NULL, `` en `schema.sql` después de `fecha_salida`.
- [ ] **Step 2: Pruebas que fallan** (`prepararBD`/`cerrarBD` como `monitor-sistema.test.js`; tomar un `id_empleado` sembrado):

```js
test("registrarEntrada guarda la IP", async () => {
  const id = await Empleado.registrarEntrada(idEmp, "192.168.31.57");
  const [[r]] = await pool.query("SELECT ip FROM historial_acceso WHERE id_acceso = ?", [id]);
  assert.equal(r.ip, "192.168.31.57");
});
test("sin IP sigue funcionando", async () => { assert.ok(await Empleado.registrarEntrada(idEmp)); });
test("accesos de hoy: 24 horas y total", async () => {
  const a = await accesosHoy();
  assert.equal(a.por_hora.length, 24);
  assert.equal(a.total, a.por_hora.reduce((x, y) => x + y, 0));
  assert.ok(a.total >= 2);
});
```

- [ ] **Step 3: Correr** `npm run test:server` (MySQL 3307 arriba) → FAIL. **Step 4: Implementar** y pasar `req.ip` en los dos llamadores. **Step 5: Correr** → PASS.
- [ ] **Step 6: Aplicar en la base real** — `npm run migrar -- database/migraciones/015_acceso_ip.sql` → "✔ Migración aplicada."
- [ ] **Step 7: Commit** — `"Monitor: IP en historial de accesos y accesos por hora"`

---

### Task 5: MySQL a fondo, discos, archivos, logs y respaldos

**Files:**
- Modify: `server/services/monitorService.js`
- Test: `server/tests/monitor-detalle.test.js` (nuevo; las de respaldo usan carpeta temporal, la de MySQL usa BD)

**Interfaces:**
- Produces:
  - `infoMysql(): Promise<{ version, uptime_s, hilos, max_conexiones, consultas_lentas, tamano_mb, tablas, top_tablas: { nombre, mb }[] /* 5 */ }>` — caché 60 s; incluye lo de `infoPool()`.
  - `discos(): Promise<{ etiqueta, ruta, total_gb, libre_gb, usado_pct, es_datos: boolean }[]>` — unidad del sistema (`process.env.SystemDrive + "\\"` en Windows, `/` en otros) y la del proyecto, sin repetir la misma unidad.
  - `desgloseStorage(): Promise<{ carpeta, archivos, mb }[]>` — subcarpetas de `storage/` (Evidencias_Tickets, Manuales, Insumos, Perfiles); reutiliza el recorrido de `metricasStorage` con caché 60 s.
  - `infoLogs(): Promise<{ archivos, kb }>` — carpeta `logs/` de la raíz.
  - `evaluarRespaldo(dir: string, ahora = Date.now()): Promise<{ estado: "ok"|"atrasado"|"sin_respaldo", fecha: string|null, horas: number|null, mb: number|null, mismo_disco: boolean }>` — carpeta `respaldo_*` más reciente por fecha de modificación; `atrasado` si > 48 h; `mismo_disco` compara la letra de unidad (o `stat.dev`) con `storage/`. El peso se guarda 10 min en caché.
  - `infoRespaldo()` = `evaluarRespaldo(process.env.BACKUP_DIR || <raíz>/Backups)`.

- [ ] **Step 1: Pruebas que fallan:**

```js
test("sin carpeta de respaldos → sin_respaldo, sin lanzar", async () => {
  assert.equal((await evaluarRespaldo(path.join(os.tmpdir(), "no-existe-xyz"))).estado, "sin_respaldo");
});
test("toma el respaldo más reciente y lo marca atrasado a las 49 h", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "resp-"));
  fs.mkdirSync(path.join(dir, "respaldo_viejo")); fs.mkdirSync(path.join(dir, "respaldo_nuevo"));
  fs.writeFileSync(path.join(dir, "respaldo_nuevo", "base.sql"), "x".repeat(1024));
  const hace49h = new Date(Date.now() - 49 * 3600e3);
  fs.utimesSync(path.join(dir, "respaldo_viejo"), new Date(0), new Date(0));
  fs.utimesSync(path.join(dir, "respaldo_nuevo"), hace49h, hace49h);
  const r = await evaluarRespaldo(dir);
  assert.equal(r.estado, "atrasado"); assert.equal(r.horas, 49);
});
test("MySQL: versión, máximo de conexiones y top 5 tablas", async () => {
  const m = await infoMysql();
  assert.match(m.version, /^\d+\.\d+/); assert.ok(m.max_conexiones > 0); assert.ok(m.top_tablas.length <= 5);
});
test("discos: al menos uno, sin unidades repetidas", async () => {
  const d = await discos(); assert.ok(d.length >= 1);
  assert.equal(new Set(d.map(x => x.ruta)).size, d.length);
});
```

- [ ] **Step 2–4: Correr (FAIL) → implementar → correr (PASS).**
- [ ] **Step 5: Commit** — `"Monitor: MySQL, discos, archivos, logs y respaldos"`

---

### Task 6: Reglas de "Requiere atención"

**Files:**
- Create: `server/services/monitor-alertas.js`
- Test: `server/tests/monitor-alertas.test.js` (nuevo, sin BD)

**Interfaces:**
- Consumes: forma del estado de Task 7 (`servicios`, `recursos.ram`, `discos`, `respaldo`, `ultima`, `fallidos_por_ip`, `errores_5xx_hora`).
- Produces: `calcularAlertas(e): { nivel: "critico"|"aviso", clave: string, titulo: string, detalle: string }[]` (críticas primero) y `estadoGeneral(alertas): { nivel: "Operativo"|"Con avisos"|"Crítico", avisos: number }`.

- [ ] **Step 1: Pruebas que fallan** — un caso por cada umbral de Global Constraints, en el borde exacto. Base sana `ok()` → `[]` y `"Operativo"`. Ejemplos:

```js
test("disco 85 % es aviso y 90 % es crítico", () => {
  assert.equal(calcularAlertas(ok({ discos: [{ etiqueta: "C:", usado_pct: 85, libre_gb: 30 }] }))[0].nivel, "aviso");
  assert.equal(calcularAlertas(ok({ discos: [{ etiqueta: "C:", usado_pct: 90, libre_gb: 20 }] }))[0].nivel, "critico");
  assert.deepEqual(calcularAlertas(ok({ discos: [{ etiqueta: "C:", usado_pct: 84, libre_gb: 40 }] })), []);
});
test("sin respaldo es crítico; atrasado o mismo disco es aviso", () => {
  assert.equal(calcularAlertas(ok({ respaldo: { estado: "sin_respaldo" } }))[0].titulo, "No hay respaldos");
});
test("correo a 501 ms avisa; a 500 no", () => { /* servicios[clave=correo].ms */ });
test("3 fallidos de la misma IP avisan e incluyen la IP en el detalle", () => { /* fallidos_por_ip: new Map([["192.168.31.91", 3]]) */ });
test("servicio en error es crítico y estadoGeneral lo refleja", () => { /* estadoGeneral(...).nivel === "Crítico" */ });
test("críticas antes que avisos", () => { /* orden */ });
```

- [ ] **Step 2–4: Correr (FAIL) → implementar → correr (PASS).** Detalles en una frase, p. ej. `"Último hace 6 días, en el mismo disco."`, `"Quedan 68 GB libres."`.
- [ ] **Step 5: Commit** — `"Monitor: reglas de requiere atención"`

---

### Task 7: Endpoints del monitor

**Files:**
- Modify: `server/services/monitorService.js` (`estadoSistema`)
- Modify: `server/controllers/monitor-controller.js`, `server/routes/monitor-routes.js`
- Modify: `server/tests/monitor-sistema.test.js`

**Interfaces:**
- Consumes: Tasks 1–6.
- Produces:
  - `estadoSistema()` conserva todas sus claves actuales (la parte de operación las sigue usando) y agrega: `cpu: { total_pct, nucleos, modelo, mhz }`, `discos`, `mysql` (reemplaza a `db`), `respaldo`, `archivos: { carpetas, logs }`, `conectados` (ahora el de `conectadosAhora`), `accesos_hoy`, `fallidos` (`loginsFallidos()`), `seguridad: { ...metricasSeguridad(), https: boolean, ip, puerto, url, interfaces }`, `rutas: { uso, lentas }`, `alertas` y `estado_general`. `http` trae `peticiones_hoy` y `pico_min`.
  - `GET /api/monitor/historial?rango=1h|24h` → `{ rango, muestras: Muestra[] }`; cualquier otro `rango` → 400 `{ error: "rango debe ser 1h o 24h" }`.

- [ ] **Step 1: Ampliar `monitor-sistema.test.js`** (las pruebas actuales se quedan; el `db` existente pasa a `mysql`):

```js
test("trae alertas con estado general", () => {
  assert.ok(Array.isArray(estado.alertas));
  assert.ok(["Operativo", "Con avisos", "Crítico"].includes(estado.estado_general.nivel));
});
test("conectados, accesos de hoy y seguridad", () => {
  assert.ok(Array.isArray(estado.conectados));
  assert.equal(estado.accesos_hoy.por_hora.length, 24);
  assert.equal(typeof estado.seguridad.https, "boolean");
});
test("rutas y respaldo presentes", () => {
  assert.ok(Array.isArray(estado.rutas.uso)); assert.ok(["ok", "atrasado", "sin_respaldo"].includes(estado.respaldo.estado));
});
```

  y una prueba de la ruta de historial con un `req`/`res` falso al controlador: `rango=7d` → status 400; `rango=1h` → `{ rango: "1h", muestras: [] }` o arreglo.
- [ ] **Step 2–4: Correr `npm run test:server` (FAIL) → implementar → (PASS).** Cada sección nueva pasa por `seccion()` para que un fallo no tumbe la respuesta.
- [ ] **Step 5: Commit** — `"Monitor: endpoint ampliado e historial"`

---

### Task 8: Gráficas y piezas visuales del cliente

**Files:**
- Create: `client/src/components/Monitor/Graficas.jsx`
- Modify: `client/src/components/Monitor/monitor-utils.js`, `client/src/components/Monitor/MonitorPrimitivos.jsx`
- Test: `client/tests/monitor-graficas.test.js` (nuevo)

**Interfaces:**
- Produces:
  - `puntosSerie(valores: (number|null)[], ancho: number, alto: number, max?: number): string` — `"x,y x,y"` para `<polyline>`; `null` se salta; un solo valor da una línea plana; `max` por defecto el mayor (mínimo 1).
  - `<Chispa T valores color alto=22 relleno />` (mini-gráfica); `<GraficaArea T series={[{ valores, color, tipo: "area"|"linea"|"barras", max? }]} etiquetasX alto=130 />`; `<Barras T valores color etiquetasX />`; `<Dona T partes={[{ valor, color, etiqueta }]} />`. Con menos de 2 valores muestran "Reuniendo datos…".
  - Primitivos nuevos: `<Seccion T titulo icono acento? acciones?>` (sobre `Card` + `Card.Header`), `<Fila T etiqueta grafica valor estado? />`, `<Estado nivel="ok"|"aviso"|"critico"|"neutro">texto</Estado>`, `<Medidor T pct color />`, `<SelectorRango valor onCambio />` (1 h / 24 h).

- [ ] **Step 1: Pruebas que fallan:**

```js
test("puntos de una serie de 3 valores", () => {
  expect(puntosSerie([0, 5, 10], 100, 20)).toBe("0,20 50,10 100,0");
});
test("null se salta y un solo valor es línea plana", () => {
  expect(puntosSerie([0, null, 10], 100, 20)).toBe("0,20 100,0");
  expect(puntosSerie([7], 100, 20)).toBe("0,0 100,0");
});
test("Chispa con un valor muestra 'Reuniendo datos…'", () => { /* render con testing-library */ });
```

- [ ] **Step 2–4: `npm run test:client` (FAIL) → implementar → (PASS).** Los SVG llevan `role="img"` y `aria-label` con el último valor.
- [ ] **Step 5: Commit** — `"Monitor: gráficas SVG y piezas visuales"`

---

### Task 9: Página — barra, semáforo, actividad, equipo y lateral

**Files:**
- Modify: `client/src/pages/Admin/MonitorHelpDesk.jsx`
- Create: `client/src/components/Monitor/MonitorBarra.jsx`, `MonitorSemaforo.jsx`, `MonitorActividad.jsx`, `MonitorEquipo.jsx`, `MonitorAtencion.jsx`, `MonitorRedSeguridad.jsx`
- Modify: `client/src/components/Monitor/MonitorBitacora.jsx` (estilo del lateral)
- Modify: `ESTILOS_MONITOR` en `monitor-utils.js` (cuadrícula: principal + lateral de 280 px fijo con `position: sticky`; una columna bajo 1100 px)

**Interfaces:**
- Consumes: Task 7 (respuesta) y Task 8 (piezas).
- Produces: la página carga `/api/monitor/historial?rango=` cada 60 s y al cambiar el selector (estado `rango`, por defecto `"24h"`); conserva la carga actual de `sistema`, tickets y solicitudes según el intervalo.

- [ ] **Step 1: Barra** según el boceto (logo blanco, nombre, `host · IP:puerto · sistema · CPU · RAM`, pastilla de `estado_general`, reloj, intervalo, actualizar, exportar con menú JSON/CSV, modo oscuro, pantalla completa, botón naranja "Panel"). Todos los botones de icono con `aria-label`.
- [ ] **Step 2: Semáforo** de 8 celdas (MySQL, API Node, Tiempo real, Correo, Zoho, Storage, Respaldo, HTTPS) con icono lucide (`Database`, `Server`, `Radio`, `Mail`, `Globe`, `HardDrive`, `History`, `Lock`), barra de color arriba y dato clave. 4 columnas bajo 900 px, 2 en teléfono.
- [ ] **Step 3: Actividad** (`GraficaArea` peticiones/p95/errores + fila de 4 cifras) y **Equipo** (CPU con chispa, barras por núcleo, RAM, cada disco con `Medidor` y su estado).
- [ ] **Step 4: Lateral**: `MonitorAtencion` (lista de `alertas`; vacío → "Todo en orden" en verde), `MonitorRedSeguridad`, `MonitorBitacora`.
- [ ] **Step 5: Verificar** — `npm run lint`, `npm run test:client`, `npm run build` sin errores; levantar con `npm run all`, entrar como admin a `/admin/monitor` y comparar con el boceto en claro, oscuro y a 390 px de ancho.
- [ ] **Step 6: Commit** — `"Monitor: barra, semáforo, actividad, equipo y lateral"`

---

### Task 10: Página — conectados, accesos, rutas, tarjetas, operación y limpieza

**Files:**
- Create: `client/src/components/Monitor/MonitorConectados.jsx`, `MonitorAccesos.jsx`, `MonitorRutas.jsx`, `MonitorMysql.jsx`, `MonitorNode.jsx`, `MonitorArchivos.jsx`, `MonitorOperacionResumen.jsx`
- Delete: `MonitorCabecera.jsx`, `MonitorKpis.jsx`, `MonitorConexiones.jsx`, `MonitorRecursos.jsx`, `MonitorTelemetria.jsx`, `MonitorOperacion.jsx`, `MonitorIncidencias.jsx` (antes: `grep -rn` de cada nombre en `client/` para confirmar que solo los usa la página)
- Modify: `construirCsv` en `monitor-utils.js` (agrega secciones CONECTADOS y ACCESOS FALLIDOS)
- Test: ampliar `client/tests/monitor-graficas.test.js` con `construirCsv`

**Interfaces:**
- Consumes: Tasks 7–9.

- [ ] **Step 1: Prueba que falla:**

```js
test("CSV incluye conectados con su IP", () => {
  const csv = construirCsv({ servicios: [], conectados: [{ nombre: "Laura Ríos", rol: "Usuario", ips: ["192.168.31.57"], pestanas: 1, desde: "2026-12-04T09:15:00Z" }], fallidos: { recientes: [] }, eventos: [] });
  expect(csv).toContain("CONECTADOS"); expect(csv).toContain('"192.168.31.57"');
});
```

- [ ] **Step 2: Correr** → FAIL; implementar `construirCsv`; correr → PASS.
- [ ] **Step 3: Conectados**: tabla (iniciales con color fijo por id, punto verde o ámbar si la última actividad pasó de 15 min, rol en etiqueta, departamento · sucursal, IPs, icono `Monitor`/`Smartphone` + navegador · sistema, "desde" con duración, última actividad, pestañas); muestra 10 y un botón "Ver todos (N)" que expande; chispa de `en_linea` en la cabecera.
- [ ] **Step 4: Accesos de hoy** (`Barras` de 07 a 20 h + lista de fallidos con IP) y **Rutas** (pestañas "Más usadas" / "Más lentas"; p95 > 500 ms en ámbar).
- [ ] **Step 5: MySQL, Node y Archivos** como en el boceto (chispas de `consultas_s` y `rss_mb`, `Dona` del desglose de storage, fila roja si el respaldo no está `ok`) y **Operación** compacta con botón "Ver tickets →" a `/admin/tickets` (confirmar la ruta en `client/src/main.jsx`).
- [ ] **Step 6: Borrar componentes viejos** y verificar que nada los importa.
- [ ] **Step 7: Verificar** — `npm run lint`, `npm run test`, `npm run build`; revisión visual como en Task 9; con dos navegadores abiertos con usuarios distintos, ambos aparecen en "Conectados ahora" con su IP.
- [ ] **Step 8: Commit** — `"Monitor: conectados, accesos, rutas, MySQL, Node, archivos y operación"`

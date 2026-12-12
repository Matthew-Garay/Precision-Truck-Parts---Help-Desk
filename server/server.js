/**
 * server.js
 *
 * Punto de entrada del servidor backend de Precision HelpDesk.
 *
 * Responsabilidades en orden de ejecucion:
 *
 * 1. Valida que las variables de entorno criticas esten definidas antes de arrancar.
 *    Si alguna falta el proceso termina inmediatamente con codigo 1.
 *
 * 2. Crea la aplicacion Express, el servidor HTTP nativo y la instancia de Socket.io
 *    montada sobre ese servidor HTTP (no sobre Express directamente).
 *
 * 3. Configura la autenticacion de Socket.io: cada conexion entrante debe presentar
 *    un JWT valido en socket.handshake.auth.token. El socket se une automaticamente
 *    a la sala "empleado_{id}" y, si el rol es 1 (admin), tambien a la sala "admins".
 *    Esto permite enviar notificaciones dirigidas por rol o por empleado especifico.
 *
 * 4. Aplica middlewares globales:
 *    - compression : comprime las respuestas HTTP con gzip/deflate
 *    - helmet      : establece cabeceras de seguridad HTTP (CSP, CORP, HSTS, etc.)
 *                    CORP se relaja a "cross-origin" para que el visor de PDF pueda
 *                    leer los archivos servidos desde /storage
 *    - cors        : restringe las peticiones al origen definido en CORS_ORIGIN
 *    - express.json: parsea el cuerpo JSON con limite de 2 MB
 *
 * 5. Sirve archivos estaticos:
 *    - /storage : archivos de evidencias y manuales (bloquea .json y .env)
 *
 * 6. Registra todas las rutas de la API bajo los prefijos:
 *    /api/auth        - autenticacion, empleados y recuperacion de contrasena
 *    /api/categorias  - catalogo de categorias
 *    /api/tickets     - gestion completa de tickets de soporte
 *    /api/solicitudes - solicitudes de insumos e inventario
 *    /api/manuales    - subida, edicion y eliminacion de manuales PDF
 *
 * 7. Inicia los workers de tareas programadas (scheduledJobs) pasandoles la
 *    instancia de io para que puedan emitir eventos de Socket.io.
 *
 * 8. Escucha en el puerto definido en la variable PORT (por defecto 3001).
 *
 * Variables de entorno requeridas:
 *   JWT_SECRET   - clave secreta para firmar y verificar tokens JWT
 *   DB_HOST      - host de la base de datos MySQL
 *   DB_USER      - usuario de la base de datos
 *   DB_PASSWORD  - contrasena de la base de datos
 *   DB_NAME      - nombre de la base de datos
 *
 * Variables de entorno opcionales:
 *   PORT         - puerto de escucha (default: 3001)
 *   CORS_ORIGIN  - origen permitido para CORS (default: http://localhost:5173)
 *   NODE_ENV     - entorno de ejecucion (production activa trust proxy y oculta detalles de error)
 *
 * @module server/server
 * @requires path
 * @requires url
 * @requires express
 * @requires http
 * @requires os
 * @requires socket.io
 * @requires cors
 * @requires cookie-parser
 * @requires compression
 * @requires helmet
 * @requires jsonwebtoken
 * @requires ./config/db.js
 * @requires ./middlewares/auth-middleware.js
 * @requires ./config/socket-instance.js
 * @requires ./config/mailer.js
 * @requires ./workers/scheduled-jobs.js
 * @requires ./routes/categorias-routes.js
 * @requires ./routes/auth-routes.js
 * @requires ./routes/tickets-routes.js
 * @requires ./routes/solicitudes-routes.js
 * @requires ./routes/manuales-routes.js
 * @requires ./routes/conocimiento-routes.js
 * @requires ./services/conocimiento.js
 * @exports (ninguno: punto de entrada / efectos)
 */
import { writeSync } from "fs";
import { dirname } from "path";
import { fileURLToPath }   from "url";

// Primero: todo console.error/warn se guarda también en logs/errores-AAAA-MM-DD.log
import "./utils/logger.js";
// Antes de leer APP_URL/CORS_ORIGIN: si la IP de la PC cambió, usar la nueva.
import { ipsLocales } from "./utils/ajustar-ip.js";
import express           from "express";
import { createServer }  from "http";
import { networkInterfaces } from "os";
import { Server }        from "socket.io";
import cors              from "cors";
import cookieParser      from "cookie-parser";
import compression       from "compression";
import helmet            from "helmet";
import jwt               from "jsonwebtoken";
import path              from "path";
import pool              from './config/db.js';
import { RUTA_EVIDENCIAS, verEvidencia } from './middlewares/evidencia-acceso.js';
import { requireAuth } from './middlewares/auth-middleware.js';
import monitorRoutes from './routes/monitor-routes.js';
import { registrarPeticion, registrarEvento } from './services/telemetria.js';
import { tokenDeCabeceraCookie } from './utils/sesion-cookie.js';
import { setIO }         from './config/socket-instance.js';
import { smtpConfigurado } from './config/mailer.js';
import { iniciarWorkers, getStockEnviadoHoy } from './workers/scheduled-jobs.js';
import { iniciarMuestreo } from './services/historial.js';
import { contarEnLinea } from './services/monitorService.js';
import categoriasRoutes  from './routes/categorias-routes.js';
import authRoutes        from './routes/auth-routes.js';
import ticketsRoutes     from './routes/tickets-routes.js';
import solicitudesRoutes from './routes/solicitudes-routes.js';
import { verImagenInsumo } from './controllers/insumos-controller.js';
import manualesRoutes    from './routes/manuales-routes.js';
import { insumosConStockCritico } from './services/alertas-stock.js';
import { rutaFotoExistente } from './services/foto-empleado.js';
import conocimientoRoutes from './routes/conocimiento-routes.js';
import asistenteRoutes    from './routes/asistente-routes.js';
import Conocimiento      from './services/conocimiento.js';
import { MANUALES_DIR }  from './middlewares/upload-manuales.js';

const REQUIRED_ENV = ["JWT_SECRET", "DB_HOST", "DB_USER", "DB_PASSWORD", "DB_NAME"];
const RUNTIME_REQUIRED = process.env.NODE_ENV === "production"
  ? [...REQUIRED_ENV, "APP_URL", "CORS_ORIGIN"]
  : REQUIRED_ENV;
const missing = RUNTIME_REQUIRED.filter(k => !process.env[k]);
if (missing.length > 0) {
  console.error(`[❌ ERROR] Variables de entorno faltantes: ${missing.join(", ")}`);
  if (process.env.NODE_ENV === "production") {
    console.error(`[❌ ERROR] APP_URL y CORS_ORIGIN son obligatorias en produccion.`);
  }
  process.exit(1);
}

// Una clave corta permite falsificar sesiones por fuerza bruta.
if (process.env.NODE_ENV === "production" && String(process.env.JWT_SECRET).length < 32) {
  console.error("[❌ ERROR] JWT_SECRET debe tener al menos 32 caracteres en producción.");
  console.error("           Genera una con: node -e \"console.log(require('crypto').randomBytes(48).toString('base64'))\"");
  process.exit(1);
}

const __dirname  = dirname(fileURLToPath(import.meta.url));
const app        = express();
const httpServer = createServer(app);
// Optimizaciones de rendimiento para alta concurrencia:
// - keepAliveTimeout extendido para reducir handshakes TLS repetidos
// - headersTimeout proporcionado con margen de seguridad
// - maxConnections alto para soportar cientos de usuarios simultáneos
// - maxRequestsPerSocket para evitar DOS por keep-alive abusivo
httpServer.keepAliveTimeout    = 65000;
httpServer.headersTimeout      = 70000;
httpServer.maxConnections      = 2000;
httpServer.requestTimeout      = 120000;
httpServer.maxRequestsPerSocket = 1000;
const PORT        = process.env.PORT || 3001;
const CORS_ORIGIN  = process.env.CORS_ORIGIN || "http://localhost:5173";
const CORS_ORIGINS = CORS_ORIGIN;

// -- Socket.io ------------------------------------------------
const io = new Server(httpServer, {
  cors: { origin: CORS_ORIGINS, methods: ["GET", "POST"], credentials: true },
});
setIO(io);

// Middleware de autenticacion de Socket.io.
// Verifica el JWT de la cookie de sesión (hd_sesion) del handshake antes de aceptar la conexion.
// Igual que requireAuth: un token emitido antes del ultimo cierre de sesion
// (token_version mayor en BD) se rechaza. Sin esto, un token viejo podia
// unirse a la sala de OTRO empleado si los ids se renumeraban.
io.use(async (socket, next) => {
  const token = tokenDeCabeceraCookie(socket.handshake.headers.cookie);
  if (!token) return next(new Error("No autorizado"));
  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    const [[emp]] = await pool.query(
      "SELECT token_version FROM empleado WHERE id_empleado = ? LIMIT 1",
      [payload.id_empleado]
    );
    if (!emp || (emp.token_version ?? 0) > Number(payload.ver ?? 0))
      return next(new Error("Sesion cerrada"));
    socket.data.usuario = payload;
    next();
  } catch {
    next(new Error("Token invalido"));
  }
});

// Al conectarse, une al socket a su sala personal y a la sala de admins si corresponde.
// Tambien emite alertas de stock critico al admin si no se le enviaron hoy.
io.on("connection", async (socket) => {
  const { id_empleado, id_rol } = socket.data.usuario;
  socket.join(`empleado_${id_empleado}`);
  if (id_rol !== 1) return;
  socket.join("admins");

  try {
    const stockEnviadoHoy = getStockEnviadoHoy();
    if (!stockEnviadoHoy) return;
    // Fecha LOCAL (toISOString es UTC: después de las 5 p.m. ya era "mañana" y la alerta se repetía).
    const hoy = new Date().toLocaleDateString("en-CA");
    if (stockEnviadoHoy.get(id_empleado) === hoy) return;

    const criticos = await insumosConStockCritico(pool);
    if (criticos.length === 0) return;

    criticos.forEach(ins => {
      socket.emit("insumo:stock_critico", {
        id_insumo:  ins.id_insumo,
        nombre:     ins.nombre,
        stock:      ins.stock,
        nivel:      ins.stock === 0 ? "agotado" : "bajo",
        imagen_url: ins.imagen_url || null,
      });
    });
    stockEnviadoHoy.set(id_empleado, hoy);
  } catch { /* no bloquear la conexion si falla la consulta de stock */ }
});

// -- Handlers de errores no capturados -----------------------
process.on("uncaughtException",  (err) => console.error("[uncaughtException]",  err));
process.on("unhandledRejection", (err) => console.error("[unhandledRejection]", err));

// Registra la causa de una salida con código distinto de 0. Usa writeSync porque
// en Windows la salida por tubería es asíncrona y se perdería al salir.
process.on("exit", (codigo) => {
  if (codigo !== 0) writeSync(2, `[proceso] salida con código ${codigo} · ${new Date().toLocaleString("es-MX")}\n`);
});

// -- Cierre ordenado del servidor ----------------------------
// io.close() cierra los WebSockets y después el servidor HTTP. Antes solo se
// llamaba httpServer.close(), que espera a que terminen las conexiones WebSocket:
// el proceso quedaba colgado hasta el timeout y salía con código 1 sin aviso.
// Timeout de 10 segundos como respaldo para no quedarse colgado.
let cerrando = false;
const shutdown = (signal) => {
  if (cerrando) return;
  cerrando = true;
  console.info(`[proceso] cierre ordenado por ${signal}`);
  setTimeout(() => {
    console.error("[proceso] el cierre tardó más de 10 s; se fuerza la salida");
    process.exit(1);
  }, 10_000).unref();
  io.close(async () => {
    try { await pool.end(); } catch {}
    process.exit(0);
  });
};
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT",  () => shutdown("SIGINT"));
if (process.platform === "win32") {
  process.on("SIGHUP",   () => shutdown("SIGHUP"));   // cierre de la ventana de la consola
  process.on("SIGBREAK", () => shutdown("SIGBREAK")); // Ctrl+Break
}

// Se confia en el proxy inverso para obtener la IP real del cliente.
// Necesario para que express-rate-limit identifique correctamente al usuario:
//   - En produccion detras de Nginx/Apache (1 salto).
//   - En desarrollo detras del proxy de Vite, que envia X-Forwarded-For
//     (solo se confia en loopback, es decir, el mismo equipo).
// Sin esto, express-rate-limit registra ERR_ERL_UNEXPECTED_X_FORWARDED_FOR.
if (process.env.NODE_ENV === "production") app.set("trust proxy", 1);
else app.set("trust proxy", "loopback");

// -- Middlewares globales -------------------------------------
// Compresión gzip/brotli para reducir el ancho de banda
app.use(compression({
  level: 6,
  threshold: 1024,
  filter: (req, res) => {
    // No comprimir archivos ya comprimidos
    if (req.headers["x-no-compression"]) return false;
    return compression.filter(req, res);
  },
}));
app.use(helmet({
  crossOriginResourcePolicy:  { policy: "cross-origin" },
  crossOriginOpenerPolicy:    false,
  originAgentCluster:         false,
  referrerPolicy:             { policy: "strict-origin-when-cross-origin" },
  contentSecurityPolicy: {
    directives: {
      defaultSrc:  ["'self'"],
      scriptSrc:   ["'self'"],
      workerSrc:   ["'self'", "blob:"],
      styleSrc:    ["'self'", "'unsafe-inline'"],
      styleSrcElem:["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
      fontSrc:    ["'self'", "data:", "https://fonts.gstatic.com"],
      imgSrc:      ["'self'", "data:", "blob:"],
      connectSrc:  (() => {
        const hosts = new Set([`localhost:${PORT}`]);
        try { if (process.env.APP_URL) hosts.add(new URL(process.env.APP_URL).host); } catch {}
        try { if (process.env.CORS_ORIGIN) hosts.add(new URL(process.env.CORS_ORIGIN).host); } catch {}
        const list = ["'self'"];
        for (const h of hosts) { list.push(`ws://${h}`, `wss://${h}`); }
        return list;
      })(),
      objectSrc:      ["'none'"],
      frameSrc:       ["'self'", "blob:"],
      frameAncestors: ["'self'"],
      upgradeInsecureRequests: null,
    },
  },
  permittedCrossDomainPolicies: { permittedPolicies: "none" },
  xContentTypeOptions: true,
  xFrameOptions: false,
}));
app.use(cors({ origin: CORS_ORIGINS, credentials: true }));
app.use((_req, res, next) => { res.setHeader("ngrok-skip-browser-warning", "1"); next(); });
// Lee cookies (state OAuth de Zoho) antes de cualquier ruta
app.use(cookieParser());
app.use(express.json({ limit: "2mb" }));
app.use(express.urlencoded({ extended: true, limit: "2mb" }));

// Telemetría: tiempo y código de cada petición /api (para el monitor).
app.use("/api", (req, res, next) => {
  const t0 = process.hrtime.bigint();
  res.on("finish", () => registrarPeticion(res.statusCode, Number(process.hrtime.bigint() - t0) / 1e6, {
    // Ruta con parámetros (ej. GET /api/tickets/:id_ticket); sin ruta de Express queda indefinida.
    ruta: req.route ? `${req.method} ${req.baseUrl}${req.route.path}` : undefined,
    ip: req.ip,
  }));
  next();
});

// Servidor de archivos estaticos para /storage.
// Bloquea el acceso a archivos .json y .env por seguridad.
// Aplica cabeceras de cache de 7 dias para imagenes y PDFs.
// Fotos de tickets: privadas (sesión + dueño del ticket o administrador).
// Va ANTES del estático, que ya no las sirve.
app.get(RUTA_EVIDENCIAS, ...verEvidencia);
// Manuales: solo con sesión (cualquier empleado autenticado, igual que la lista).
app.use((req, res, next) => {
  if (!/^\/storage\/Manuales\//.test(req.path)) return next();
  return requireAuth(req, res, next);
});

app.use("/storage", (req, res, next) => {
  // Fotos de perfil: privadas, solo por /api/empleados/:id/foto.
  if (/^\/Perfiles\//i.test(req.path)) return res.status(404).end();
  const blocked = /(\.json|\.env)$/i;
  if (blocked.test(req.path)) return res.status(403).json({ error: "Acceso no permitido" });
  if (/\.pdf$/i.test(req.path)) {
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", "inline");
    res.setHeader("X-Content-Type-Options", "nosniff");
  }
  if (/\.(jpg|jpeg|png|gif|webp|pdf)$/i.test(req.path)) {
    // Manuales requieren sesión: caché solo del navegador, nunca compartida.
    res.setHeader("Cache-Control", req.path.startsWith("/Manuales/") ? "private, max-age=3600" : "public, max-age=604800, immutable");
  }
  next();
}, express.static(path.resolve(__dirname, "../storage")));

// Foto de perfil del empleado (viene de Zoho). Solo la propia persona o un admin.
app.get("/api/empleados/:id/foto", requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const esPropia = Number(req.usuario?.id_empleado) === id;
  if (!esPropia && req.usuario?.id_rol !== 1) return res.status(403).end();
  const ruta = rutaFotoExistente(id);
  if (!ruta) return res.status(404).end();
  res.setHeader("Cache-Control", "private, max-age=86400");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.sendFile(ruta);
});

// -- Rutas ----------------------------------------------------
app.get("/api/ping", (_req, res) => res.json({ status: "ok", message: "Servidor HelpDesk activo" }));


app.get("/api/health", requireAuth, (_req, res) => {
  const poolInfo = pool.pool?.pool ?? {};
  res.json({
    status:      "ok",
    uptime:      Math.floor(process.uptime()),
    memory_mb:   Math.round(process.memoryUsage().heapUsed / 1024 / 1024),
    connections: {
      total:   poolInfo._allConnections?.length    ?? "n/a",
      free:    poolInfo._freeConnections?.length   ?? "n/a",
      queue:   poolInfo._connectionQueue?.length   ?? "n/a",
    },
    node_env: process.env.NODE_ENV || "development",
  });
});

// Las rutas de autenticacion no deben ser cacheadas por el navegador ni proxies.
app.use("/api/auth", (_req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});

app.use("/api/categorias",  categoriasRoutes);
app.use("/api/auth",        authRoutes);
app.use("/api/tickets",     ticketsRoutes);
app.use("/api/solicitudes", solicitudesRoutes);
app.use("/api/manuales",    manualesRoutes);
app.use("/api/monitor",     monitorRoutes);
app.use("/api/conocimiento", conocimientoRoutes);
app.use("/api/asistente", asistenteRoutes);

// Foto de un insumo para la celda de Zoho Sheets. Pública a propósito: Zoho no envía sesión.
app.get("/api/insumos/:id/imagen", verImagenInsumo);

// Cualquier ruta /api/* no registrada retorna JSON con 404, nunca HTML.
app.use("/api", (req, res) => {
  res.status(404).json({ error: `Ruta no encontrada: ${req.method} ${req.path}` });
});

// En produccion, Express sirve el build del frontend para cualquier ruta no-API.
if (process.env.NODE_ENV === "production") {
  const distPath = path.resolve(__dirname, "../dist");
  // Archivos del build con hash en el nombre (index-CSWVmRiQ.js): cambian de
  // nombre en cada versión, así que el navegador los guarda un año y no los
  // vuelve a pedir. Lo demás (imágenes de public/) un día; index.html se revisa
  // siempre para que todos reciban la versión nueva al actualizar el sistema.
  const CON_HASH = /-[A-Za-z0-9_-]{8}\.(js|mjs|css|woff2?|wasm)$/;
  app.use(express.static(distPath, {
    index: false,
    setHeaders: (res, ruta) => {
      if (CON_HASH.test(ruta))        res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
      else if (ruta.endsWith(".html")) res.setHeader("Cache-Control", "no-cache");
      else                             res.setHeader("Cache-Control", "public, max-age=86400");
    },
  }));
  app.get("/{*path}", (req, res) => {
    // Un archivo que no existe responde 404 (no la página de la app): así una
    // miniatura faltante cae a la foto completa en vez de recibir HTML.
    if (/^\/(storage|assets|fotos)\//.test(req.path)) return res.status(404).end();
    res.setHeader("Cache-Control", "no-cache");
    res.sendFile(path.join(distPath, "index.html"));
  });
}

// Middleware global de errores. Captura cualquier error no manejado en los controladores.
// En produccion oculta el detalle del error 500 para no exponer informacion interna.
// Errores de carga de archivos (multer): traen mensajes en inglés y sin status,
// así que en producción llegaban al usuario como "Error interno". Se traducen.
const ERRORES_ARCHIVO = {
  LIMIT_FILE_SIZE:       "Un archivo es demasiado pesado. Usa una foto o video más ligero.",
  LIMIT_FILE_COUNT:      "Adjuntaste demasiados archivos. Quita algunos e inténtalo de nuevo.",
  LIMIT_UNEXPECTED_FILE: "Adjuntaste demasiados archivos. Quita algunos e inténtalo de nuevo.",
  LIMIT_PART_COUNT:      "El formulario trae demasiados datos.",
};

app.use((err, req, res, _next) => {
  if (err?.name === "MulterError") {
    console.warn("[Archivo rechazado]", err.code, req.path);
    return res.status(err.code === "LIMIT_FILE_SIZE" ? 413 : 400)
      .json({ error: ERRORES_ARCHIVO[err.code] || "No se pudo recibir el archivo. Inténtalo de nuevo." });
  }
  console.error("[Error no manejado]", err);
  registrarEvento("ERROR", "API", `${req.method} ${req.path}: ${err?.message || err}`);
  const status = err.status || err.statusCode || 500;
  const isProd = process.env.NODE_ENV === "production";
  const generico = "Ocurrió un problema en el sistema. Inténtalo de nuevo; si continúa, avisa a Soporte Técnico.";
  res.status(status).json({
    error: isProd && status === 500 ? generico : (err.message || generico),
  });
});

// -- Arranque -------------------------------------------------
// HOST=127.0.0.1 en producción: Node solo acepta conexiones del propio equipo
// (Caddy publica HTTPS). En desarrollo 0.0.0.0 permite entrar desde la red local.
// Si HOST es una IP que esta PC ya no tiene (cambió de red), escuchar ahí
// tumbaba el arranque (EADDRNOTAVAIL): se usa 0.0.0.0 y se avisa.
let HOST = process.env.HOST || "0.0.0.0";
if (/^\d+\.\d+\.\d+\.\d+$/.test(HOST) && !["0.0.0.0", "127.0.0.1"].includes(HOST) && !ipsLocales().includes(HOST)) {
  console.warn(`[red] HOST=${HOST} no existe en esta PC; el servidor escucha en todas las interfaces. Actualiza HOST en server/.env.`);
  HOST = "0.0.0.0";
  process.env.HOST = HOST;
}
// Si el puerto está ocupado (EADDRINUSE) u otro error al escuchar, no hay servidor
// que atender: se sale con código 1 en vez de quedar vivo sin escuchar.
httpServer.on("error", (err) => {
  console.error(`[❌ ERROR] No se pudo escuchar en ${HOST}:${PORT}: ${err.code || err.message}`);
  process.exit(1);
});
httpServer.listen(PORT, HOST, async () => {
  const line = "-".repeat(52);

  const ahora = new Date();
  const fecha = ahora.toLocaleDateString("es-MX", { day: "2-digit", month: "2-digit", year: "numeric" });
  const hora  = ahora.toLocaleTimeString("es-MX", { hour12: false });

  console.log(`\n${line}`);
  console.log(`  Precision HelpDesk - Mesa de Ayuda (HelpDesk)`);
  console.log(`  Arrancado el ${fecha} a las ${hora}`);
  console.log(line);

  console.log(`  Backend  ->  ✅  http://localhost:${PORT}`);
  if (process.env.APP_URL) {
    console.log(`  Publico  ->  ✅  ${process.env.APP_URL}`);
  } else {
    console.log(`  Frontend ->  ⚠️  http://localhost:5174  (levántalo con: npm run dev)`);
  }

  // Si HOST fija una IP concreta, el backend solo escucha ahí: se muestra solo esa.
  const nets = networkInterfaces();
  const hostFijo = process.env.HOST && !["0.0.0.0", "127.0.0.1", "localhost"].includes(process.env.HOST) ? process.env.HOST : null;
  for (const iface of Object.values(nets))
    for (const addr of iface)
      if (addr.family === "IPv4" && !addr.internal && (!hostFijo || addr.address === hostFijo))
        console.log(`  Red      ->  ✅  http://${addr.address}:${PORT}  (LAN)`);

  try {
    const conn = await pool.getConnection();
    conn.release();
    console.log(`  DB       ->  ✅  MySQL`);
  } catch {
    console.log(`  DB       ->  ❌  MySQL sin conexion`);
  }

  console.log(`  Socket   ->  ${httpServer.listening ? "✅" : "❌"}  WebSockets`);
  console.log(`  Workers  ->  ✅  Iniciando jobs programados`);
  console.log(`  SMTP     ->  ${smtpConfigurado() ? `✅  Correos activos (${process.env.SMTP_HOST}:${process.env.SMTP_PORT})` : "⚠️  No configurado - correos desactivados"}`);
  console.log(`  JWT      ->  ${process.env.JWT_SECRET ? "✅  Configurado" : "❌  JWT_SECRET faltante"}`);

  console.log(line + "\n");

  iniciarWorkers(io);
  iniciarMuestreo(contarEnLinea);

  // Base de conocimiento: extrae en segundo plano el texto de los PDF que aún
  // no lo tienen (los subidos antes de esta función) para poder buscar dentro.
  setTimeout(() => {
    Conocimiento.indexarPendientes(MANUALES_DIR)
      .then(n => { if (n) console.log(`  [conocimiento] Texto extraído de ${n} manual(es) PDF`); })
      .catch(e => console.warn("[conocimiento] No se pudo indexar los PDF:", e.message));
  }, 3000).unref();
});

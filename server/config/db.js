/**
 * db.js
 *
 * Configura y exporta el pool de conexiones a la base de datos MySQL.
 * Utiliza mysql2/promise para conexiones asincronas con soporte de promesas nativas.
 *
 * La configuracion se toma completamente de variables de entorno cargadas por dotenv:
 *   DB_HOST     - host del servidor MySQL
 *   DB_PORT     - puerto del servidor MySQL
 *   DB_USER     - usuario de la base de datos
 *   DB_PASSWORD - contrasena del usuario
 *   DB_NAME     - nombre de la base de datos
 *   DB_SSL      - si es "true" y el host no es localhost, activa SSL con verificacion de certificado
 *
 * El pool permite un maximo de 10 conexiones simultaneas, cola ilimitada y un timeout
 * de 10 segundos por conexion. La zona horaria esta fijada en -06:00 (Hermosillo, Mexico)
 * para que todas las fechas almacenadas y leidas sean consistentes con el horario local.
 *
 * Al iniciar el modulo se intenta obtener una conexion de prueba. Si falla, el proceso
 * termina con codigo 1 para evitar que el servidor arranque sin base de datos disponible.
 *
 * @module server/config/db
 * @requires mysql2/promise
 * @requires dotenv
 * @requires path
 * @requires url
 * @exports pool (default)
 */
import mysql from "mysql2/promise";
import dotenv from "dotenv";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";

// quiet: true evita el segundo banner "injected env (0)" de dotenv v17, ya que
// load-env.js cargo las variables antes. Se conserva como red de seguridad por
// si este modulo se importa sin pasar por load-env.js.
dotenv.config({ path: resolve(dirname(fileURLToPath(import.meta.url)), "../.env"), quiet: true });

// Pool de conexiones a MySQL. Se reutilizan conexiones en lugar de abrir una nueva
// por cada peticion, lo que mejora el rendimiento bajo carga concurrente.
const pool = mysql.createPool({
  host:               process.env.DB_HOST,
  port:               process.env.DB_PORT,
  user:               process.env.DB_USER,
  password:           process.env.DB_PASSWORD,
  database:           process.env.DB_NAME,
  waitForConnections: true,
  // 20 conexiones bastan para una mesa de ayuda interna y no saturan un
  // MySQL pequeño (max_connections = 151 por defecto). Antes: 100 / 500.
  connectionLimit:    Number(process.env.DB_POOL_SIZE) || 20,
  queueLimit:         200,
  connectTimeout:     30000,
  timezone:           "-06:00",
  namedPlaceholders:  false,
  decimalNumbers:     true,
  ...(process.env.DB_HOST !== "localhost" && process.env.DB_SSL === "true"
    ? { ssl: { rejectUnauthorized: true } }
    : {}),
});

// `timezone` de arriba solo afecta a cómo mysql2 convierte fechas de JS; NOW() y
// CURDATE() usan la zona de la SESIÓN, que por defecto es la del servidor MySQL
// (UTC en la nube y en la CI). Se fija en cada conexión nueva para que coincidan.
pool.on("connection", (conn) => conn.query("SET time_zone = '-06:00'"));

const REINTENTOS_MAX = 10;
// Verificar conexión al iniciar. Antes, un fallo terminaba el proceso: una caída
// breve de MySQL tumbaba todo el sistema y las pruebas morían si el pool se cerraba
// antes de que esta verificación acabara. Ahora reintenta con espera creciente.
function verificarConexion(intento = 1) {
  if (process.env.NODE_ENV === "test") return;
  pool.getConnection()
    .then(conn => { conn.release(); })
    .catch(err => {
      if (err.code === "POOL_CLOSED") return;
      console.error(`❌ MySQL — intento ${intento} de conexión falló:`, err.message);
      if (intento < REINTENTOS_MAX) {
        setTimeout(() => verificarConexion(intento + 1), Math.min(30000, 2000 * intento)).unref();
      }
    });
}
verificarConexion();

export default pool;

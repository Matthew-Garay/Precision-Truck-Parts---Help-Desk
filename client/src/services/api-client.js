/**
 * api-client.js
 *
 * Módulo central de comunicación HTTP.
 *
 * SESIÓN:
 *   El JWT vive SOLO en una cookie httpOnly ("hd_sesion") que pone el servidor.
 *   El JavaScript no puede leerla (protege contra robo por XSS) y el navegador
 *   la envía sola en cada petición al mismo origen.
 *
 *   - Login / Zoho: el servidor emite la cookie; el cliente solo guarda datos
 *     públicos del empleado.
 *   - Al recargar, la cookie sigue ahí; si expiró, el backend responde 401 y
 *     apiFetch() llama clearSession() y redirige a /login.
 *   - Al cerrar sesión, el servidor borra la cookie.
 *
 *   Datos en localStorage (sin secretos):
 *     "usuario"   — datos públicos del empleado autenticado
 *     "id_acceso" — id del registro de sesión activa
 *
 * clearSession() — borra usuario + id_acceso y redirige a /login.
 * apiFetch()     — envía CSRF header, serializa body y lleva la cookie.
 *
 * @module client/services/api-client
 * @exports clearSession
 * @exports apiFetch
 * @exports API (default)
 * @exports API_ROUTES
 */
// Base URL fija desde variable de entorno — nunca proviene de input del usuario
const API_BASE = import.meta.env.VITE_API_URL ?? "";

// Lista blanca de rutas permitidas — el escaner puede verificar que son literales
const API_ROUTES = {
  // Auth
  LOGIN:              "/api/auth/login",
  LOGOUT:             "/api/auth/logout",
  RECUPERAR:          "/api/auth/recuperar",
  VERIFICAR_CODIGO:   "/api/auth/verificar-codigo",
  RESET_PASSWORD:     "/api/auth/reset-password",
  PERFIL:             (id) => `/api/auth/perfil/${Number(id)}`,
  EMPLEADOS:          "/api/auth/empleados",
  EMPLEADO:           (id) => `/api/auth/empleados/${Number(id)}`,
  DEPARTAMENTOS:      "/api/auth/departamentos",
  ROLES:              "/api/auth/roles",
  ACCESOS:            (id) => `/api/auth/accesos/${Number(id)}`,
  ACCESOS_ALL:        "/api/auth/accesos",
  SUCURSALES:         "/api/auth/sucursales",
  // Tickets
  TICKETS:            "/api/tickets",
  TICKET:             (id) => `/api/tickets/${Number(id)}`,
  TICKET_CALIFICAR:   (id) => `/api/tickets/${Number(id)}/calificar`,
  TICKET_EDITAR:      (id) => `/api/tickets/${Number(id)}/editar`,
  TICKET_IMAGENES:    (id) => `/api/tickets/${Number(id)}/imagenes`,
  TICKET_CANCELAR:    (id) => `/api/tickets/${Number(id)}/cancelar`,
  TICKETS_EMPLEADO:   (id) => `/api/tickets/empleado/${Number(id)}`,
  TICKETS_METRICAS:   "/api/tickets/metricas",
  TICKETS_RENDIMIENTO: "/api/tickets/rendimiento",
  // Solicitudes
  SOLICITUDES:        "/api/solicitudes",
  SOLICITUD:          (id) => `/api/solicitudes/${Number(id)}`,
  SOLICITUD_ESTATUS:  (id) => `/api/solicitudes/${Number(id)}/estatus`,
  SOLICITUD_ITEMS:    (id) => `/api/solicitudes/${Number(id)}/items`,
  SOLICITUD_RUTA:     (id) => `/api/solicitudes/${Number(id)}/ruta`,
  SOLICITUD_OBS: (id) => `/api/solicitudes/${Number(id)}/observacion`,
  SOLICITUD_MOVIMIENTOS: (id) => `/api/solicitudes/${Number(id)}/movimientos`,
  SOLICITUDES_EMP:    (id) => `/api/solicitudes/empleado/${Number(id)}`,
  SOLICITUDES_PEND:   "/api/solicitudes/pendientes",
  INSUMOS:            "/api/solicitudes/insumos",
  INSUMO:             (id) => `/api/solicitudes/insumos/${Number(id)}`,
  INSUMO_ACTIVO:      (id) => `/api/solicitudes/insumos/${Number(id)}/activo`,
  INSUMO_VISIBLE:     (id) => `/api/solicitudes/insumos/${Number(id)}/visible-publico`,
  SALIDAS:            "/api/solicitudes/salidas",
  INSUMO_FOTO:        (id) => `/api/solicitudes/insumos/${Number(id)}/foto`,
  INSUMO_ENTRADA:     (id) => `/api/solicitudes/insumos/${Number(id)}/entrada`,
  INSUMO_MOVIMIENTOS: (id) => `/api/solicitudes/insumos/${Number(id)}/movimientos`,
  MOVIMIENTOS_INSUMOS: "/api/solicitudes/movimientos",
  MOVIMIENTO:         (id) => `/api/solicitudes/movimientos/${Number(id)}`,
  INVENTARIO:         "/api/solicitudes/inventario",
  // Categorias / Manuales
  CATEGORIAS:         "/api/categorias",
  MANUALES:           "/api/manuales",
  MANUAL:             (id) => `/api/manuales/${Number(id)}`,
  REFRESH_TOKEN:      "/api/auth/refresh-token",
  PING:               "/api/ping",
};

export { API_ROUTES };

// -- Sesión: la cookie httpOnly "hd_sesion" la maneja el servidor ------------
// El JWT ya NO se guarda en el navegador (ni en localStorage ni en memoria):
// el servidor lo entrega en una cookie httpOnly que el JavaScript no puede
// leer, y el navegador la envía sola en cada petición al mismo origen. Por eso
// las URLs de archivos (imágenes, PDFs) no llevan token.

/** URL de un archivo protegido (manuales): exige sesión, la cookie viaja sola. */
export const urlProtegido = (ruta) => `${API_BASE}${ruta}`;

/**
 * PUT de un cuerpo binario (p. ej. una imagen JPEG). apiFetch serializa objetos a JSON,
 * por eso aquí se envía el Blob tal cual, con su Content-Type.
 */
export const apiUploadBinario = (ruta, blob, tipo = "image/jpeg") =>
  fetch(`${API_BASE}${ruta}`, {
    method: "PUT",
    headers: { "Content-Type": tipo, "x-requested-with": "XMLHttpRequest" },
    body: blob,
  });

/** URL de una foto de ticket: exige sesión; la cookie viaja sola (funciona en <img>). */
export const urlEvidencia = (folio, nombre) =>
  `${API_BASE}/storage/Evidencias_Tickets/${encodeURIComponent(folio)}/${nombre}`;

// Versiones anteriores guardaban el JWT en localStorage ("_tk"). Se borra al cargar.
try { localStorage.removeItem("_tk"); } catch { /* sin acceso a storage */ }

// Limpia toda la sesión y redirige al login
// Versiones anteriores guardaban la contraseña en texto plano en "_pwd".
// Se borra en cuanto carga la app para no dejarla en el navegador.
try { sessionStorage.removeItem("_pwd"); } catch { /* sin acceso a storage */ }

export function clearSession() {
  localStorage.removeItem("_tk");
  localStorage.removeItem("_sesion_renovada");
  localStorage.removeItem("usuario");
  localStorage.removeItem("id_acceso");
  localStorage.removeItem("_ultima_actividad");
  sessionStorage.removeItem("pwd_actual");
  window.location.replace("/login");
}

// ── Mensajes de error entendibles para el usuario ─────────────────────────
export const MSG_SIN_CONEXION =
  "No hay conexión con el sistema. Revisa que tu equipo tenga red e inténtalo de nuevo.";

const MSG_POR_ESTATUS = {
  401: "Tu sesión terminó. Vuelve a iniciar sesión.",
  403: "No tienes permiso para hacer esta acción.",
  404: "No se encontró lo que buscas; puede que ya no exista.",
  413: "Los archivos son demasiado pesados. Quita algunos o usa archivos más ligeros.",
  429: "Hiciste demasiados intentos seguidos. Espera unos minutos e inténtalo de nuevo.",
};
const MSG_FALLA_SISTEMA =
  "Ocurrió un problema en el sistema. Inténtalo de nuevo; si continúa, avisa a Soporte Técnico.";

/** Mensajes técnicos del servidor que no le dicen nada al usuario. */
const esTecnico = (m) => /^(error (del servidor|interno)|error interno del servidor|internal server error|ruta no encontrada)/i.test(String(m || "").trim());

/**
 * Convierte la respuesta de error de la API en un texto claro para el usuario.
 *   - Usa los mensajes de validación del servidor (errores[].mensaje) o `error`
 *     cuando son entendibles.
 *   - Si no hay mensaje útil, explica según el código HTTP.
 * @param {object|null} data      cuerpo JSON de la respuesta (o null)
 * @param {number}      [status]  código HTTP
 * @param {string}      [respaldo] texto si no se sabe qué pasó
 */
export function textoError(data, status, respaldo = MSG_FALLA_SISTEMA) {
  const validacion = Array.isArray(data?.errores) && data.errores.length
    ? data.errores.map(e => e?.mensaje).filter(Boolean).join(". ")
    : "";
  if (validacion) return validacion;
  const msg = typeof data?.error === "string" ? data.error : typeof data?.mensaje === "string" ? data.mensaje : "";
  if (msg && !esTecnico(msg)) return msg;
  if (MSG_POR_ESTATUS[status]) return MSG_POR_ESTATUS[status];
  if (status >= 500) return MSG_FALLA_SISTEMA;
  return respaldo;
}

/** Texto para un error atrapado en catch (sin conexión, etc.). */
export const textoExcepcion = (err, respaldo = MSG_FALLA_SISTEMA) =>
  err?.message && !esTecnico(err.message) && !/failed to fetch|networkerror|load failed/i.test(err.message)
    ? err.message
    : (/failed to fetch|networkerror|load failed/i.test(err?.message || "") ? MSG_SIN_CONEXION : respaldo);

export async function apiFetch(endpoint, options = {}) {
  // endpoint debe ser un string que empiece con /api/ — validacion defensiva
  if (typeof endpoint !== "string" || !endpoint.startsWith("/api/"))
    throw new Error("Endpoint invalido");

  const method  = (options.method || "GET").toUpperCase();
  const headers = { ...(options.headers || {}) };

  if (["POST", "PUT", "PATCH", "DELETE"].includes(method))
    headers["x-requested-with"] = "XMLHttpRequest";

  if (options.body && typeof options.body === "object" && !(options.body instanceof FormData))
    headers["Content-Type"] = "application/json";

  // La cookie de sesión viaja sola (mismo origen). La URL final se construye concatenando la base fija con el endpoint validado
  const url = API_BASE + endpoint;
  let res;
  try {
    res = await fetch(url, {
      ...options,
      headers,
      body: options.body && typeof options.body === "object" && !(options.body instanceof FormData)
        ? JSON.stringify(options.body)
        : options.body,
    });
  } catch (err) {
    if (err?.name === "AbortError") throw err;
    // El navegador solo dice "Failed to fetch" (en inglés): se traduce a algo útil.
    throw new Error(MSG_SIN_CONEXION);
  }

  if (res.status === 401) {
    clearSession();
    return res;
  }
  return res;
}

// Export default como API para compatibilidad con componentes existentes
const API = API_BASE;
export default API;

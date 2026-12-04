/**
 * session.js
 *
 * Módulo de persistencia de sesión del usuario autenticado.
 *
 * MECANISMO DE PERSISTENCIA:
 *   Todos los datos de sesión se almacenan en localStorage del navegador,
 *   lo que garantiza que el estado de autenticación se mantenga al:
 *     - Navegar entre los diferentes módulos de la aplicación (tickets,
 *       inventario, manuales, solicitudes, perfil, dashboard)
 *     - Recargar la página (F5 / Ctrl+R)
 *     - Abrir nuevas pestañas del mismo origen
 *     - Cerrar y reabrir el navegador
 *
 *   Claves almacenadas en localStorage (ninguna contiene secretos):
 *     "usuario"   — datos públicos del empleado (sin password ni datos sensibles)
 *     "id_acceso" — id del registro en historial_acceso para el logout
 *     "_sesion_renovada" — cuándo se renovó la cookie por última vez
 *
 *   El JWT NO está en el navegador: vive en la cookie httpOnly "hd_sesion"
 *   que pone el servidor y que el navegador envía sola.
 *
 *   Flujo de rehidratación al recargar:
 *     1. main.jsx pide POST /api/auth/refresh-token si la última renovación
 *        tiene más de 30 min; el servidor renueva la cookie
 *     2. Si la cookie expiró (401), apiFetch() llama clearSession() y redirige a /login
 *
 *   Solo se persisten los campos de CAMPOS_PUBLICOS para evitar almacenar
 *   información sensible (password, datos internos) en el navegador.
 *
 * @module client/utils/session
 * @exports getUsuario
 * @exports setUsuario
 * @exports clearUsuario
 * @exports getIdAcceso
 * @exports setIdAcceso
 * @exports clearIdAcceso
 */

const CAMPOS_PUBLICOS = ["id_empleado", "num_empleado", "nombre", "ap_paterno", "ap_materno",
                         "email", "id_rol", "rol", "departamento", "id_departamento",
                         "id_sucursal", "sucursal", "nombre_sucursal", "area", "foto_url"];

function filtrarUsuario(u) {
  if (!u || typeof u !== "object") return null;
  return Object.fromEntries(
    CAMPOS_PUBLICOS.filter(k => k in u).map(k => [k, u[k]])
  );
}

export const getUsuario = () => {
  try {
    const u = JSON.parse(localStorage.getItem("usuario") || "null");
    return u || null;
  } catch { return null; }
};

export const setUsuario    = (u)  => localStorage.setItem("usuario", JSON.stringify(filtrarUsuario(u)));
export const clearUsuario  = ()   => localStorage.removeItem("usuario");
export const getIdAcceso   = ()   => localStorage.getItem("id_acceso");
export const setIdAcceso   = (id) => localStorage.setItem("id_acceso", String(id));
export const clearIdAcceso = ()   => localStorage.removeItem("id_acceso");

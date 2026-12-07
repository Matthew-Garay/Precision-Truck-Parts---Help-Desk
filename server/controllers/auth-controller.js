/**
 * auth-controller.js
 *
 * Controlador encargado de la autenticacion de usuarios y la gestion
 * completa de empleados dentro del sistema HelpDesk.
 *
 * Funciones exportadas:
 *
 *   login
 *     Recibe email y contrasena. Verifica que el empleado existe y esta activo,
 *     compara la contrasena con el hash almacenado usando bcrypt, cierra cualquier
 *     sesion huerfana previa, registra la nueva entrada en el historial de accesos
 *     y retorna un JWT firmado con duracion de 12 horas junto a los datos del usuario.
 *
 *   logout
 *     Recibe el id_acceso y registra la fecha de salida en el historial de accesos.
 *     Esta ruta es publica intencionalmente porque sendBeacon (cierre de pestana)
 *     no puede enviar el encabezado Authorization.
 *
 *   actualizarPerfil
 *     Permite al propio empleado actualizar su nombre, apellidos, correo y contrasena.
 *     Para cambiar la contrasena basta la sesion autenticada y la politica de contrasena.
 *     Verifica que el id del parametro de ruta coincide con el id del JWT para
 *     impedir que un usuario modifique el perfil de otro.
 *
 *   getAllEmpleados
 *     Retorna la lista completa de empleados. Nunca incluye el campo password.
 *
 *   getEmpleadoById
 *     Retorna los datos de un empleado especifico por su id.
 *
 *   crearEmpleado
 *     Crea un nuevo empleado con todos sus campos obligatorios. Hashea la contrasena
 *     con bcrypt (12 rounds) antes de guardarla. Retorna el empleado creado.
 *
 *   updateEmpleadoAdmin
 *     Permite a un administrador actualizar cualquier campo de cualquier empleado,
 *     incluyendo rol, departamento, estatus y contrasena.
 *
 *   getDepartamentos
 *     Retorna el catalogo de departamentos disponibles.
 *
 *   getRoles
 *     Retorna el catalogo de roles disponibles.
 *
 *   getAccesos
 *     Retorna el historial de accesos paginado de un empleado especifico.
 *
 *   getAllAccesos
 *     Retorna el historial de accesos paginado de todos los empleados (solo admin).
 *
 * @module server/controllers/auth-controller
 * @requires ../services/empleado.js
 * @requires bcryptjs
 * @requires jsonwebtoken
 * @requires crypto
 * @requires ../config/db.js
 * @requires ../middlewares/validate.js
 * @requires ../utils/helpers.js
 * @exports refreshToken
 * @exports login
 * @exports logout
 * @exports getAccesos
 * @exports getEmpleadoById
 * @exports getAllEmpleados
 * @exports getDepartamentos
 * @exports getSucursales
 * @exports getRoles
 * @exports updateEmpleadoAdmin
 * @exports crearEmpleado
 * @exports getAllAccesos
 * @exports actualizarPerfil
 */
import Empleado from '../services/empleado.js';
import bcrypt   from "bcryptjs";
import jwt      from "jsonwebtoken";
import pool     from '../config/db.js';
import { validarEmailCorporativo } from '../middlewares/validate.js';
import { isProd } from '../utils/helpers.js';
import { registrarLoginFallido } from '../services/telemetria.js';
import { olvidarVersionToken } from '../middlewares/auth-middleware.js';
import crypto from "crypto";
import { emitirCodigoAcceso } from './reset-controller.js';
import { smtpConfigurado } from '../config/mailer.js';
import { urlFoto, borrarFotoEmpleado } from '../services/foto-empleado.js';
import { emitirSesion, borrarSesion, tokenDePeticion } from '../utils/sesion-cookie.js';

const errDetalle = (err) => isProd() ? {} : { detalle: err.message };

// Hash de referencia (12 rondas, igual que las contraseñas reales) para
// igualar el tiempo de respuesta cuando el correo no existe.
const HASH_REFERENCIA = bcrypt.hashSync("referencia-sin-uso-" + Math.random(), 12);

export const refreshToken = async (req, res) => {
  try {
    const [[emp]] = await pool.query(
      "SELECT id_empleado, CASE rol WHEN 'Administrador' THEN 1 ELSE 2 END AS id_rol, token_version, estatus FROM empleado WHERE id_empleado = ? LIMIT 1",
      [req.usuario.id_empleado]
    );
    if (!emp) return res.status(401).json({ error: "Usuario no encontrado" });
    if (emp.estatus?.toLowerCase() !== "activo")
      return res.status(403).json({ error: "Usuario inactivo, contacte al administrador" });

    const token = jwt.sign(
      { id_empleado: emp.id_empleado, id_rol: emp.id_rol, ver: emp.token_version },
      process.env.JWT_SECRET,
      { expiresIn: "12h" }
    );
    emitirSesion(res, token);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: "Error al renovar token", ...errDetalle(err) });
  }
};

/** 401 genérico del login; anota el intento fallido (IP y correo enmascarado) para el monitor. */
const rechazarLogin = (req, res, email) => {
  registrarLoginFallido(req.ip, email);
  return res.status(401).json({ error: "Correo o contraseña incorrectos" });
};

export const login = async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password)
    return res.status(400).json({ error: "Correo y contraseña son requeridos" });
  // Defensa en profundidad: schemaLogin ya aplica la política de dominios
  // (middleware validate), pero se repite aquí por si la ruta cambia. Se
  // responde con el mismo mensaje genérico para no revelar información.
  if (validarEmailCorporativo(email) !== null)
    return rechazarLogin(req, res, email);
  try {
    const empleado = await Empleado.findByEmail(email);
    // Un empleado eliminado (borrado lógico) se trata como si no existiera.
    if (!empleado || Number(empleado.eliminado) === 1) {
      // Mismo costo de bcrypt que un intento real, para que el tiempo de
      // respuesta no revele si el correo existe.
      await bcrypt.compare(password, HASH_REFERENCIA);
      return rechazarLogin(req, res, email);
    }
    // La contraseña se valida ANTES de revelar el estatus: sin ella, un
    // desconocido no puede saber si el correo existe o está inactivo.
    const coincide = await bcrypt.compare(password, empleado.password);
    if (!coincide)
      return rechazarLogin(req, res, email);
    if (empleado.estatus?.toLowerCase() !== "activo")
      return res.status(403).json({ error: "Usuario inactivo, contacta al administrador" });

    await Empleado.cerrarSesionesHuerfanas(empleado.id_empleado);
    const id_acceso = await Empleado.registrarEntrada(empleado.id_empleado);

    // El token lleva la version vigente: si despues el usuario cierra sesion,
    // `token_version` sube y este token deja de servir.
    const token = jwt.sign(
      { id_empleado: empleado.id_empleado, id_rol: empleado.id_rol, ver: empleado.token_version ?? 0 },
      process.env.JWT_SECRET,
      { expiresIn: "12h" }
    );

    // El JWT viaja solo en la cookie httpOnly: el cuerpo ya no lo incluye.
    emitirSesion(res, token);
    res.json({
      ok: true,
      id_acceso,
      usuario: {
        id_empleado:     empleado.id_empleado,
        num_empleado:    empleado.num_empleado,
        nombre:          empleado.nombre,
        ap_paterno:      empleado.ap_paterno,
        ap_materno:      empleado.ap_materno || "",
        email:           empleado.email,
        id_rol:          empleado.id_rol,
        rol:             empleado.id_rol === 1 ? "admin" : "usuario",
        departamento:    empleado.nombre_departamento,
        id_departamento: empleado.id_departamento,
        id_sucursal:     empleado.id_sucursal || null,
        sucursal:        empleado.nombre_sucursal || null,
        foto_url:        urlFoto(empleado.id_empleado, empleado.foto_actualizada),
      },
    });
  } catch (err) {
    res.status(500).json({ error: "Error del servidor", ...errDetalle(err) });
  }
};

export const logout = async (req, res) => {
  const { id_acceso } = req.body;
  if (!id_acceso) return res.status(400).json({ error: "id_acceso requerido" });
  try {
    // Verificar que el id_acceso pertenece al empleado que hace logout.
    // Aunque la ruta es pública (por sendBeacon), validamos con el token
    // si viene presente para evitar que alguien cierre sesiones ajenas.
    const tokenActual = tokenDePeticion(req);
    if (tokenActual) {
      try {
        // Usar verify (no decode) para validar la firma antes de confiar en el payload
        const payload = jwt.verify(tokenActual, process.env.JWT_SECRET);
        if (payload?.id_empleado) {
          const [[acceso]] = await pool.query(
            "SELECT id_empleado FROM historial_acceso WHERE id_acceso = ? LIMIT 1",
            [id_acceso]
          );
          if (acceso && acceso.id_empleado !== payload.id_empleado)
            return res.status(403).json({ error: "No autorizado" });
          /* Invalidacion del token sin tabla de lista negra: se sube la
             generacion del empleado y todos los JWT emitidos antes quedan
             inservibles. Cierra sesion en todos los dispositivos. */
          await pool.query(
            "UPDATE empleado SET token_version = token_version + 1 WHERE id_empleado = ?",
            [payload.id_empleado]
          );
          olvidarVersionToken(payload.id_empleado);
        }
      } catch { /* token inválido o expirado — continuar sin revocar */ }
    }
    await Empleado.registrarSalida(id_acceso);
    borrarSesion(res);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: "Error del servidor", ...errDetalle(err) });
  }
};

export const getAccesos = async (req, res) => {
  const { id } = req.params;
  const idNum  = parseInt(id, 10);
  if (isNaN(idNum) || idNum <= 0)
    return res.status(400).json({ error: "ID inválido" });
  const limit  = Math.min(parseInt(req.query.limit) || 50, 200);
  const page   = Math.max(parseInt(req.query.page)  || 1, 1);
  const offset = (page - 1) * limit;
  try {
    const { rows, total } = await Empleado.getAccesos(idNum, { limit, offset });
    res.json({ data: rows, total, page, limit, pages: Math.ceil(total / limit) });
  } catch (err) {
    res.status(500).json({ error: "Error del servidor", ...errDetalle(err) });
  }
};

export const getEmpleadoById = async (req, res) => {
  const { id } = req.params;
  try {
    const emp = await Empleado.findById(parseInt(id, 10));
    if (!emp) return res.status(404).json({ error: "Empleado no encontrado" });
    res.json(emp);
  } catch (err) {
    res.status(500).json({ error: "Error del servidor", ...errDetalle(err) });
  }
};

export const getAllEmpleados = async (req, res) => {
  try {
    const empleados = await Empleado.getAll();
    res.json(empleados);
  } catch (err) {
    res.status(500).json({ error: "Error del servidor", ...errDetalle(err) });
  }
};

export const getDepartamentos = async (req, res) => {
  try {
    const deps = await Empleado.getDepartamentos();
    res.json(deps);
  } catch (err) {
    res.status(500).json({ error: "Error del servidor", ...errDetalle(err) });
  }
};

export const getDirecciones = async (req, res) => {
  try {
    const direcciones = await Empleado.getDirecciones();
    res.json(direcciones);
  } catch (err) {
    res.status(500).json({ error: "Error del servidor", ...errDetalle(err) });
  }
};

export const getSucursales = async (req, res) => {
  try {
    const sucursales = await Empleado.getSucursales();
    res.json(sucursales);
  } catch (err) {
    res.status(500).json({ error: "Error del servidor", ...errDetalle(err) });
  }
};

export const getRoles = async (req, res) => {
  try {
    const roles = await Empleado.getRoles();
    res.json(roles);
  } catch (err) {
    res.status(500).json({ error: "Error del servidor", ...errDetalle(err) });
  }
};

export const updateEmpleadoAdmin = async (req, res) => {
  const idNum = parseInt(req.params.id, 10);
  if (isNaN(idNum) || idNum <= 0) return res.status(400).json({ error: "ID inválido" });
  const { nombre, ap_paterno, ap_materno, email, id_rol, id_departamento, id_sucursal, estatus, password_nueva, num_empleado } = req.body;
  // Defensa en profundidad: política de dominios corporativos (además de schemaUpdateEmpleadoAdmin).
  if (email !== undefined) {
    const errEmail = validarEmailCorporativo(email);
    if (errEmail) return res.status(400).json({ error: errEmail });
  }
  try {
    const empleado = await Empleado.findById(idNum);
    // Un empleado eliminado (borrado lógico) ya no se puede editar ni reactivar.
    if (!empleado || Number(empleado.eliminado) === 1) return res.status(404).json({ error: "Empleado no encontrado" });
    const passwordHash = (password_nueva && password_nueva.trim()) ? await bcrypt.hash(password_nueva.trim(), 12) : undefined;
    await Empleado.updateAdmin(idNum, {
      num_empleado:     Object.prototype.hasOwnProperty.call(req.body, "num_empleado") ? (num_empleado && String(num_empleado).trim() ? String(num_empleado).trim() : null) : undefined,
      nombre:          nombre          || undefined,
      ap_paterno:      ap_paterno      || undefined,
      ap_materno:      ap_materno      !== undefined ? ap_materno : undefined,
      email:           email           || undefined,
      id_rol:          id_rol          ? parseInt(id_rol, 10)          : undefined,
      id_departamento: id_departamento ? parseInt(id_departamento, 10) : undefined,
      id_sucursal:     Object.prototype.hasOwnProperty.call(req.body, "id_sucursal") ? (id_sucursal || null) : undefined,
      id_direccion:    Object.prototype.hasOwnProperty.call(req.body, "id_direccion") ? (req.body.id_direccion || null) : undefined,
      estatus:         estatus         || undefined,
      password:        passwordHash,
    });
    const actualizado = await Empleado.findById(idNum);
    res.json({ ok: true, empleado: actualizado });
  } catch (err) {
    if (err.code === "ER_DUP_ENTRY") return res.status(409).json({ error: "El correo o número de empleado ya existe" });
    res.status(500).json({ error: "Error del servidor" });
  }
};

export const crearEmpleado = async (req, res) => {
  const { num_empleado, nombre, ap_paterno, ap_materno, email, id_rol, id_departamento, id_sucursal } = req.body;
  // "Enviar acceso por correo": el admin no elige la contraseña; se genera una
  // aleatoria que nadie conoce y la persona crea la suya con el código (48 h).
  const enviarAcceso = req.body.enviar_acceso === true;
  const password = enviarAcceso ? `${crypto.randomBytes(24).toString("base64url")}Aa1!` : req.body.password;
  if (!nombre || !ap_paterno || !email || !password || !id_rol || !id_departamento)
    return res.status(400).json({ error: "Todos los campos son requeridos" });
  if (password.length < 8)
    return res.status(400).json({ error: "La contraseña debe tener al menos 8 caracteres" });
  // Defensa en profundidad: política de dominios corporativos (además de schemaCrearEmpleado).
  const errEmail = validarEmailCorporativo(email);
  if (errEmail) return res.status(400).json({ error: errEmail });
  try {
    const hash = await bcrypt.hash(password, 12);
    const id = await Empleado.crear({ num_empleado, nombre, ap_paterno, ap_materno: ap_materno || "", email, password: hash, id_rol: parseInt(id_rol), id_departamento: parseInt(id_departamento), id_sucursal: id_sucursal ? parseInt(id_sucursal) : null, id_direccion: req.body.id_direccion ? parseInt(req.body.id_direccion) : null });
    const nuevo = await Empleado.findById(id);
    let acceso_enviado = false;
    if (enviarAcceso) {
      try {
        await emitirCodigoAcceso({ ...nuevo, email }, 48 * 3600e3, "48 horas");
        acceso_enviado = smtpConfigurado();
      } catch (err) {
        console.error("[empleados] No se pudo enviar el acceso por correo:", err.message);
      }
    }
    res.status(201).json({ ok: true, empleado: nuevo, ...(enviarAcceso ? { acceso_enviado } : {}) });
  } catch (err) {
    if (err.code === "ER_DUP_ENTRY") {
      // El empleado eliminado conserva su correo y número (borrado lógico):
      // avisar con claridad en lugar de un "ya existe" confuso.
      const previo = await Empleado.findByEmail(email).catch(() => null);
      if (previo && Number(previo.eliminado) === 1)
        return res.status(409).json({ error: "Ese correo pertenece a un empleado eliminado. Usa otro correo." });
      return res.status(409).json({ error: "El correo o número de empleado ya existe" });
    }
    res.status(500).json({ error: "Error del servidor" });
  }
};

/**
 * eliminarEmpleado
 * DELETE /api/auth/empleados/:id   (solo admin)
 *
 * Dos modos según los registros que tenga el empleado:
 *   - sin tickets ni solicitudes de insumos → borrado FÍSICO (se quita la fila,
 *     su historial de accesos y su foto);
 *   - con tickets o solicitudes → borrado LÓGICO: deja de aparecer en Personal y
 *     no puede iniciar sesión, pero su registro y su historial se conservan.
 * Validaciones: no puedes eliminarte a ti mismo; no se puede eliminar al último
 * administrador activo; un empleado ya eliminado responde 404.
 * Responde { ok, id_empleado, modo: "borrado" | "desactivado" }.
 */
export const eliminarEmpleado = async (req, res) => {
  const idNum = parseInt(req.params.id, 10);
  if (isNaN(idNum) || idNum <= 0) return res.status(400).json({ error: "ID inválido" });
  if (idNum === req.usuario?.id_empleado)
    return res.status(409).json({ error: "No puedes eliminar tu propia cuenta" });
  try {
    const empleado = await Empleado.findById(idNum);
    if (!empleado || Number(empleado.eliminado) === 1)
      return res.status(404).json({ error: "Empleado no encontrado" });
    if (empleado.id_rol === 1 && empleado.estatus === "Activo" && (await Empleado.contarAdminsActivos()) <= 1)
      return res.status(409).json({ error: "No se puede eliminar al último administrador activo" });

    const refs = await Empleado.contarRegistros(idNum);
    if (refs.tickets + refs.solicitudes === 0) {
      try {
        if (await Empleado.eliminarFisico(idNum)) {
          await borrarFotoEmpleado(idNum);
          return res.json({ ok: true, id_empleado: idNum, modo: "borrado" });
        }
      } catch (err) {
        // 1451: alguien creó un registro entre el conteo y el borrado → se desactiva.
        if (err?.errno !== 1451) throw err;
      }
    }

    const ok = await Empleado.eliminar(idNum, req.usuario?.id_empleado ?? null);
    if (!ok) return res.status(404).json({ error: "Empleado no encontrado" });
    res.json({ ok: true, id_empleado: idNum, modo: "desactivado" });
  } catch (err) {
    console.error("[empleados] Error al eliminar empleado:", err);
    res.status(500).json({ error: "Error del servidor", ...errDetalle(err) });
  }
};

export const getAllAccesos = async (req, res) => {
  const limit  = Math.min(parseInt(req.query.limit) || 50, 200);
  const page   = Math.max(parseInt(req.query.page)  || 1, 1);
  const offset = (page - 1) * limit;
  try {
    const { rows, total } = await Empleado.getAllAccesos({ limit, offset });
    res.json({ data: rows, total, page, limit, pages: Math.ceil(total / limit) });
  } catch (err) {
    res.status(500).json({ error: "Error del servidor", ...errDetalle(err) });
  }
};

export const actualizarPerfil = async (req, res) => {
  const { id } = req.params;
  if (parseInt(id, 10) !== req.usuario.id_empleado)
    return res.status(403).json({ error: "No puedes modificar el perfil de otro usuario" });
  const { nombre, ap_paterno, ap_materno, email, password_nueva } = req.body;
  const idNum = parseInt(id, 10);
  // Defensa en profundidad: política de dominios corporativos (además de schemaActualizarPerfil).
  if (email !== undefined) {
    const errEmail = validarEmailCorporativo(email);
    if (errEmail) return res.status(400).json({ error: errEmail });
  }
  try {
    const empleado = await Empleado.findById(idNum);
    if (!empleado) return res.status(404).json({ error: "Usuario no encontrado" });
    // Actualizar datos o cambiar la contraseña no pide contraseña actual ni código:
    // la sesión autenticada es la que identifica al usuario.
    const nuevoHash = password_nueva ? await bcrypt.hash(password_nueva, 12) : undefined;
    await Empleado.updatePerfil(idNum, { nombre, ap_paterno, ap_materno, email, password: nuevoHash });
    const actualizado = await Empleado.findById(idNum);
    res.json({
      ok: true,
      usuario: {
        id_empleado:     actualizado.id_empleado,
        num_empleado:    actualizado.num_empleado,
        nombre:          actualizado.nombre,
        ap_paterno:      actualizado.ap_paterno,
        ap_materno:      actualizado.ap_materno || "",
        email:           actualizado.email,
        id_rol:          actualizado.id_rol,
        rol:             actualizado.id_rol === 1 ? "admin" : "usuario",
        departamento:    actualizado.nombre_departamento,
        id_departamento: actualizado.id_departamento,
        id_sucursal:     actualizado.id_sucursal || null,
        sucursal:        actualizado.nombre_sucursal || null,
        nombre_sucursal: actualizado.nombre_sucursal || null,
        foto_url:        urlFoto(actualizado.id_empleado, actualizado.foto_actualizada),
      },
    });
  } catch (err) {
    res.status(500).json({ error: "Error del servidor", ...errDetalle(err) });
  }
};


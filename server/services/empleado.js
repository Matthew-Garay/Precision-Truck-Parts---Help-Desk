/**
 * empleado.js
 *
 * Modelo que encapsula todas las operaciones sobre la tabla `empleado`
 * y su historial de accesos en la tabla `historial_acceso`.
 *
 * Metodos:
 *
 *   findByEmail(email)
 *     Busca un empleado por correo electronico. Incluye el nombre de su
 *     departamento con JOIN. Retorna null si no existe.
 *     Usado en el proceso de login y recuperacion de contrasena.
 *
 *   findById(id)
 *     Busca un empleado por su id primario. Incluye departamento.
 *     Retorna null si no existe. Incluye el campo password para poder
 *     compararlo en el proceso de cambio de contrasena.
 *
 *   updatePerfil(id, campos)
 *     Actualiza nombre, apellidos, email y password del empleado.
 *     Usa COALESCE en el SQL para que solo se sobreescriban los campos
 *     que se pasen con valor distinto de null o undefined.
 *     El SQL es completamente estatico, sin construccion dinamica de columnas.
 *
 *   updateAdmin(id, campos)
 *     Igual que updatePerfil pero permite ademas cambiar num_empleado,
 *     id_rol, id_departamento y estatus. Solo lo llama el controlador admin.
 *
 *   crear(campos)
 *     Inserta un nuevo empleado con estatus "Activo" por defecto.
 *     Retorna el insertId del nuevo registro.
 *
 *   getAll()
 *     Retorna todos los empleados con nombre de departamento y nombre de rol.
 *     Nunca incluye el campo password en la consulta.
 *
 *   getResumen(id_empleado)
 *     Helper que retorna nombre completo y departamento concatenados en un
 *     solo objeto. Se usa en los controladores para enriquecer los eventos
 *     de Socket.io sin necesidad de una consulta completa del empleado.
 *
 *   getNombre(id_empleado)
 *     Helper que retorna solo el nombre completo de un empleado. Se usa
 *     en los eventos de "ticket en atencion" para incluir el nombre del tecnico.
 *
 *   getDepartamentos()
 *     Retorna el catalogo de departamentos ordenado alfabeticamente.
 *
 *   getRoles()
 *     Retorna el catalogo de roles ordenado por id.
 *
 *   cerrarSesionesHuerfanas(id_empleado)
 *     Cierra todos los registros del historial de accesos del empleado que
 *     no tienen fecha de salida. Se llama justo antes de registrar un nuevo
 *     login para mantener el historial consistente.
 *
 *   registrarEntrada(id_empleado)
 *     Inserta un nuevo registro en historial_acceso y retorna su id (id_acceso).
 *     El id_acceso se envia al frontend para usarlo al hacer logout.
 *
 *   registrarSalida(id_acceso)
 *     Actualiza la fecha de salida del registro de historial indicado.
 *
 *   getAccesos(id_empleado, { limit, offset })
 *     Retorna el historial de accesos paginado de un empleado especifico,
 *     junto con el total de registros para calcular la paginacion.
 *
 *   getAllAccesos({ limit, offset })
 *     Retorna el historial de accesos de todos los empleados paginado.
 *     Incluye nombre completo, email y departamento de cada empleado.
 *
 * @module server/services/empleado
 * @requires ../config/db.js
 * @requires ../config/cache.js
 * @exports Empleado (default)
 */
import pool from '../config/db.js';
import { cache } from '../config/cache.js';
import { urlFoto } from './foto-empleado.js';
import { olvidarVersionToken } from '../middlewares/auth-middleware.js';

const TTL_CATALOGO = 10 * 60 * 1000; // 10 minutos — catálogos casi estáticos
const TTL_NOMBRE   =  5 * 60 * 1000; // 5 minutos
const TTL_EMPLEADOS = 2 * 60 * 1000; // 2 minutos

// Esquema v2: el rol es un ENUM en empleado.rol y la baja lógica es fecha_eliminacion.
// La API sigue entregando id_rol (1 = Administrador, 2 = Usuario) y eliminado (0/1),
// así que se derivan aquí para no cambiar el contrato con el frontend.
const ROLES = Object.freeze([
  Object.freeze({ id_rol: 1, nombre_rol: "Administrador" }),
  Object.freeze({ id_rol: 2, nombre_rol: "Usuario" }),
]);
export const rolDeId = (id_rol) => (Number(id_rol) === 1 ? "Administrador" : "Usuario");
const SEL_ID_ROL    = "CASE e.rol WHEN 'Administrador' THEN 1 ELSE 2 END AS id_rol";
const SEL_ELIMINADO = "CASE WHEN e.fecha_eliminacion IS NULL THEN 0 ELSE 1 END AS eliminado";

const Empleado = {
  findByEmail: async (email) => {
    const [rows] = await pool.query(
      `SELECT e.id_empleado, e.num_empleado, e.nombre, e.ap_paterno, e.ap_materno,
              e.email, e.password, e.estatus, ${SEL_ID_ROL}, e.id_departamento,
              e.id_sucursal, e.token_version, ${SEL_ELIMINADO}, e.foto_actualizada,
              d.nombre_departamento, s.nombre_sucursal
       FROM empleado e
       LEFT JOIN departamento d ON e.id_departamento = d.id_departamento
       LEFT JOIN sucursal s     ON e.id_sucursal     = s.id_sucursal
       WHERE e.email = ? LIMIT 1`,
      [email]
    );
    return rows[0] || null;
  },

  // findById SIN password — para uso general (controladores, respuestas API)
  findById: async (id) => {
    const [rows] = await pool.query(
      `SELECT e.id_empleado, e.num_empleado, e.nombre, e.ap_paterno, e.ap_materno,
              e.email, e.estatus, ${SEL_ID_ROL}, e.rol AS nombre_rol, e.id_departamento,
              e.id_sucursal, e.id_direccion, ${SEL_ELIMINADO}, e.foto_actualizada,
              d.nombre_departamento, s.nombre_sucursal, di.nombre_direccion
       FROM empleado e
       LEFT JOIN departamento d ON e.id_departamento = d.id_departamento
       LEFT JOIN sucursal s     ON e.id_sucursal     = s.id_sucursal
       LEFT JOIN direccion di   ON e.id_direccion    = di.id_direccion
       WHERE e.id_empleado = ? LIMIT 1`,
      [id]
    );
    return rows[0] || null;
  },

  updatePerfil: async (id, { nombre, ap_paterno, ap_materno, email, password }) => {
    // SQL estático - sin construcción dinámica de nombres de columna
    await pool.query(
      `UPDATE empleado
       SET nombre     = COALESCE(?, nombre),
           ap_paterno = COALESCE(?, ap_paterno),
           ap_materno = COALESCE(?, ap_materno),
           email      = COALESCE(?, email),
           password   = COALESCE(?, password)
       WHERE id_empleado = ?`,
      [
        nombre      ?? null,
        ap_paterno  ?? null,
        ap_materno  ?? null,
        email       ?? null,
        password    ?? null,        id,
      ]
    );
    cache.delMany(["empleados:all", `empleado:nombre:${id}`]);
  },

  cerrarSesionesHuerfanas: async (id_empleado) => {
    await pool.query(
      `UPDATE historial_acceso SET fecha_salida = NOW()
       WHERE id_empleado = ? AND fecha_salida IS NULL`,
      [id_empleado]
    );
  },

  /**
   * eliminar(id, idAdmin)
   * Borrado LÓGICO: la fila se conserva (con todo su historial) pero se marca
   * como eliminada, queda Inactiva para que no pueda iniciar sesión, se
   * invalidan sus tokens (token_version + 1) y se cierran sus sesiones.
   * Devuelve false si no existía o ya estaba eliminado.
   */
  eliminar: async (id, idAdmin) => {
    const [r] = await pool.query(
      `UPDATE empleado
          SET estatus = 'Inactivo', fecha_eliminacion = NOW(),
              token_version = token_version + 1
        WHERE id_empleado = ? AND fecha_eliminacion IS NULL`,
      [id]
    );
    if (r.affectedRows === 0) return false;
    // Quién dio de baja queda en la bitácora (antes era empleado.id_elimino).
    if (idAdmin != null) {
      await pool.query(
        `INSERT INTO bitacora (entidad, id_registro, campo, valor_anterior, valor_nuevo, motivo, id_empleado)
         SELECT 'empleado', e.id_empleado, 'fecha_eliminacion', NULL,
                DATE_FORMAT(e.fecha_eliminacion, '%Y-%m-%d %H:%i:%s'), NULL, ?
           FROM empleado e WHERE e.id_empleado = ?`,
        [idAdmin, id]
      );
    }
    olvidarVersionToken(id);
    await pool.query(
      "UPDATE historial_acceso SET fecha_salida = NOW() WHERE id_empleado = ? AND fecha_salida IS NULL",
      [id]
    );
    cache.delMany(["empleados:all", `empleado:nombre:${id}`, "ticket:tecnicos", "ticket:admins"]);
    return true;
  },

  /**
   * contarRegistros(id)
   * Cuenta los registros que atan al empleado a la operación:
   *   - tickets: tickets como solicitante o técnico, más su historial de cambios;
   *   - solicitudes: solicitudes de insumos y salidas de insumos ligadas a ellas;
   *   - otros: evidencias subidas, observaciones, movimientos de inventario,
   *     manuales y anulaciones/cambios de salida (la FK los deja sin autor).
   * Solo `tickets` y `solicitudes` impiden el borrado físico; `otros` es informativo.
   * El historial de accesos (login) no cuenta: se borra junto con el empleado.
   */
  contarRegistros: async (id) => {
    // Esquema v2: el historial de cambios vive en bitacora (polimórfica, sin FK
    // sobre id_registro, pero sí sobre id_empleado con RESTRICT).
    const [[row]] = await pool.query(
      `SELECT
         (SELECT COUNT(*) FROM ticket WHERE id_empleado = ? OR id_tecnico = ?)
       + (SELECT COUNT(*) FROM bitacora WHERE id_empleado = ? AND entidad = 'ticket')        AS tickets,
         (SELECT COUNT(*) FROM solicitud WHERE id_empleado = ?)
       + (SELECT COUNT(*) FROM salida_interna WHERE id_solicitante = ?)                      AS solicitudes,
         (SELECT COUNT(*) FROM ticket_evidencia WHERE id_subio = ?)
       + (SELECT COUNT(*) FROM solicitud WHERE observacion_por = ?)
       + (SELECT COUNT(*) FROM salida_interna WHERE id_registro = ?)
       + (SELECT COUNT(*) FROM bitacora WHERE id_empleado = ? AND entidad <> 'ticket')
       + (SELECT COUNT(*) FROM movimiento_inventario WHERE id_empleado = ?)
       + (SELECT COUNT(*) FROM articulo_conocimiento WHERE creado_por = ? OR editado_por = ?) AS otros`,
      [id, id, id, id, id, id, id, id, id, id, id, id]
    );
    return {
      tickets: Number(row?.tickets) || 0,
      solicitudes: Number(row?.solicitudes) || 0,
      otros: Number(row?.otros) || 0,
    };
  },

  /**
   * eliminarFisico(id, idAdmin)
   * Borrado FÍSICO: quita la fila (y su historial de accesos por CASCADE).
   * Solo debe llamarse cuando contarRegistros() devuelve cero. Si otra
   * operación crea un registro en el ínterin, MySQL rechaza el borrado con
   * errno 1451 y el llamador debe caer al borrado lógico.
   * Devuelve false si no existía.
   */
  eliminarFisico: async (id) => {
    const [r] = await pool.query("DELETE FROM empleado WHERE id_empleado = ?", [id]);
    if (r.affectedRows === 0) return false;
    olvidarVersionToken(id);
    cache.delMany(["empleados:all", `empleado:nombre:${id}`, "ticket:tecnicos", "ticket:admins"]);
    return true;
  },

  /** Administradores activos y no eliminados (para no dejar el sistema sin admin). */
  contarAdminsActivos: async () => {
    const [[row]] = await pool.query(
      "SELECT COUNT(*) AS n FROM empleado WHERE rol = 'Administrador' AND estatus = 'Activo' AND fecha_eliminacion IS NULL"
    );
    return Number(row?.n) || 0;
  },

  // v2 no guarda la IP en historial_acceso (la columna se eliminó).
  registrarEntrada: async (id_empleado) => {
    const [result] = await pool.query(
      `INSERT INTO historial_acceso (id_empleado) VALUES (?)`,
      [id_empleado]
    );
    return result.insertId;
  },

  registrarSalida: async (id_acceso) => {
    await pool.query(
      `UPDATE historial_acceso SET fecha_salida = NOW() WHERE id_acceso = ?`,
      [id_acceso]
    );
  },

  getAccesos: async (id_empleado, { limit = 50, offset = 0 } = {}) => {
    const [rows] = await pool.query(
      `SELECT id_acceso, fecha_entrada, fecha_salida
       FROM historial_acceso
       WHERE id_empleado = ?
       ORDER BY fecha_entrada DESC
       LIMIT ? OFFSET ?`,
      [id_empleado, limit, offset]
    );
    const [[{ total }]] = await pool.query(
      `SELECT COUNT(*) AS total FROM historial_acceso WHERE id_empleado = ?`,
      [id_empleado]
    );
    return { rows, total };
  },

  // Nunca incluir password en listados
  getAll: async () => {
    const hit = cache.get("empleados:all");
    if (hit) return hit;
    const [rows] = await pool.query(
      `SELECT e.id_empleado, e.num_empleado, e.nombre, e.ap_paterno, e.ap_materno,
              e.email, e.estatus, ${SEL_ID_ROL}, e.id_departamento, e.id_sucursal,
              e.id_direccion, di.nombre_direccion, e.foto_actualizada,
              d.nombre_departamento, e.rol AS nombre_rol, s.nombre_sucursal
       FROM empleado e
       LEFT JOIN departamento d ON e.id_departamento = d.id_departamento
       LEFT JOIN sucursal s     ON e.id_sucursal     = s.id_sucursal
       LEFT JOIN direccion di   ON e.id_direccion    = di.id_direccion
       WHERE e.fecha_eliminacion IS NULL   -- borrado lógico: los eliminados no se listan
       ORDER BY e.id_empleado ASC`
    );
    const lista = rows.map(r => ({ ...r, foto_url: urlFoto(r.id_empleado, r.foto_actualizada) }));
    cache.set("empleados:all", lista, TTL_EMPLEADOS);
    return lista;
  },

  getDirecciones: async () => {
    const hit = cache.get("cat:direcciones");
    if (hit) return hit;
    const [rows] = await pool.query(`SELECT id_direccion, nombre_direccion FROM direccion ORDER BY nombre_direccion ASC`);
    cache.set("cat:direcciones", rows, TTL_CATALOGO);
    return rows;
  },

  getSucursales: async () => {
    const hit = cache.get("cat:sucursales");
    if (hit) return hit;
    const [rows] = await pool.query(`SELECT id_sucursal, nombre_sucursal FROM sucursal ORDER BY nombre_sucursal ASC`);
    cache.set("cat:sucursales", rows, TTL_CATALOGO);
    return rows;
  },

  // Helper reutilizable: nombre completo + departamento de un empleado
  getResumen: async (id_empleado) => {
    const [[row]] = await pool.query(
      `SELECT CONCAT(e.nombre,' ',e.ap_paterno) AS nombre_empleado,
              d.nombre_departamento
       FROM empleado e
       LEFT JOIN departamento d ON e.id_departamento = d.id_departamento
       WHERE e.id_empleado = ? LIMIT 1`,
      [id_empleado]
    );
    return row || { nombre_empleado: "Usuario", nombre_departamento: "Sin puesto" };
  },

  // Helper: nombre completo de un empleado por id
  getNombre: async (id_empleado) => {
    const key = `empleado:nombre:${id_empleado}`;
    const hit = cache.get(key);
    if (hit) return hit;
    const [[row]] = await pool.query(
      `SELECT CONCAT(nombre,' ',ap_paterno,IFNULL(CONCAT(' ',ap_materno),'')) AS nombre_completo FROM empleado WHERE id_empleado = ? LIMIT 1`,
      [id_empleado]
    );
    const nombre = row?.nombre_completo ?? "Soporte técnico";
    cache.set(key, nombre, TTL_NOMBRE);
    return nombre;
  },

  // Catálogo fijo: el rol ya no es una tabla sino el ENUM empleado.rol.
  getRoles: async () => ROLES.map(r => ({ ...r })),

  updateAdmin: async (id, campos) => {
    const { nombre, ap_paterno, ap_materno, email, id_departamento, id_sucursal, estatus, password, num_empleado } = campos;
    // id_rol (API) -> rol (ENUM). Solo se toca si el campo viene en la petición.
    const rolNuevo = campos.id_rol != null ? rolDeId(campos.id_rol) : null;
    // Dirección: se actualiza aparte (null la quita) solo si el campo viene en la petición.
    if (Object.prototype.hasOwnProperty.call(campos, "id_direccion"))
      await pool.query("UPDATE empleado SET id_direccion = ? WHERE id_empleado = ?", [campos.id_direccion ?? null, id]);
    // id_sucursal y num_empleado pueden ser null (quitar valor) o un valor,
    // pero si no vienen en campos no se tocan. COALESCE no sirve para limpiar
    // porque COALESCE(NULL, actual) conserva el actual; por eso se usa
    // asignación directa (= ?) cuando el campo sí fue enviado.
    const sucursalEnviada = Object.prototype.hasOwnProperty.call(campos, "id_sucursal");
    const numEnviado = Object.prototype.hasOwnProperty.call(campos, "num_empleado");
    const setNum = numEnviado ? "num_empleado     = ?," : "num_empleado     = COALESCE(?, num_empleado),";
    const paramsNum = numEnviado ? (num_empleado ?? null) : (num_empleado ?? null);
    if (sucursalEnviada) {
      await pool.query(
        `UPDATE empleado
         SET ${setNum}
             nombre          = COALESCE(?, nombre),
             ap_paterno      = COALESCE(?, ap_paterno),
             ap_materno      = COALESCE(?, ap_materno),
             email           = COALESCE(?, email),
             rol             = COALESCE(?, rol),
             id_departamento = COALESCE(?, id_departamento),
             id_sucursal     = ?,
             estatus         = COALESCE(?, estatus),
             password        = COALESCE(?, password)
         WHERE id_empleado = ?`,
        [paramsNum, nombre ?? null, ap_paterno ?? null, ap_materno ?? null, email ?? null,
         rolNuevo, id_departamento ?? null, id_sucursal ?? null,
         estatus ?? null, password ?? null, id]
      );
    } else {
      await pool.query(
        `UPDATE empleado
         SET ${setNum}
             nombre          = COALESCE(?, nombre),
             ap_paterno      = COALESCE(?, ap_paterno),
             ap_materno      = COALESCE(?, ap_materno),
             email           = COALESCE(?, email),
             rol             = COALESCE(?, rol),
             id_departamento = COALESCE(?, id_departamento),
             estatus         = COALESCE(?, estatus),
             password        = COALESCE(?, password)
         WHERE id_empleado = ?`,
        [paramsNum, nombre ?? null, ap_paterno ?? null, ap_materno ?? null, email ?? null,
         rolNuevo, id_departamento ?? null,
         estatus ?? null, password ?? null, id]
      );
    }
    cache.delMany(["empleados:all", `empleado:nombre:${id}`]);
  },

  crear: async ({ num_empleado, nombre, ap_paterno, ap_materno, email, password, id_rol, id_departamento, id_sucursal, id_direccion }) => {
    const ne = typeof num_empleado === "string" ? num_empleado.trim() : num_empleado;
    const [result] = await pool.query(
      `INSERT INTO empleado (num_empleado, nombre, ap_paterno, ap_materno, email, password, rol, id_departamento, id_sucursal, estatus)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Activo')`,
      [ne || null, nombre, ap_paterno, ap_materno, email, password, rolDeId(id_rol), id_departamento, id_sucursal ?? null]
    );
    if (id_direccion) await pool.query("UPDATE empleado SET id_direccion = ? WHERE id_empleado = ?", [id_direccion, result.insertId]);
    cache.del("empleados:all");
    return result.insertId;
  },

  getDepartamentos: async () => {
    const hit = cache.get("cat:departamentos");
    if (hit) return hit;
    const [rows] = await pool.query(
      `SELECT d.id_departamento, d.nombre_departamento
         FROM departamento d
        ORDER BY d.nombre_departamento ASC`);
    cache.set("cat:departamentos", rows, TTL_CATALOGO);
    return rows;
  },

  getAllAccesos: async ({ limit = 50, offset = 0 } = {}) => {
    const [rows] = await pool.query(
      `SELECT a.id_acceso, a.id_empleado, a.fecha_entrada, a.fecha_salida,
              CONCAT(e.nombre,' ',e.ap_paterno,' ',IFNULL(e.ap_materno,'')) AS nombre_empleado,
              e.email, d.nombre_departamento
       FROM historial_acceso a
       JOIN empleado e ON a.id_empleado = e.id_empleado
       LEFT JOIN departamento d ON e.id_departamento = d.id_departamento
       ORDER BY a.fecha_entrada DESC
       LIMIT ? OFFSET ?`,
      [limit, offset]
    );
    const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total FROM historial_acceso`);
    return { rows, total };
  },
};

export default Empleado;

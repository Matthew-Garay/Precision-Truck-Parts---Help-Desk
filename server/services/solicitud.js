/**
 * solicitud.js
 *
 * Modelo que encapsula todas las operaciones sobre las tablas `solicitud`
 * y `solicitud_insumo`. Una solicitud es una peticion de insumos que un
 * empleado crea y un administrador aprueba o rechaza.
 *
 * Metodos:
 *
 *   crear({ prioridad, id_empleado, insumos, observaciones_generales })
 *     Opera dentro de una transaccion completa con los siguientes pasos:
 *       1. Bloquea con FOR UPDATE los folios del mes actual para evitar
 *          duplicados bajo concurrencia (race condition entre peticiones simultaneas).
 *       2. Calcula el siguiente numero secuencial y genera el folio con el
 *          formato SOL-{anno}{mes}-{numero} (ej. SOL-202611-0001).
 *       3. Inserta el registro principal en la tabla solicitud.
 *       4. Verifica que todos los insumos del arreglo existen y tienen
 *          stock suficiente para la cantidad solicitada.
 *       5. Inserta los registros de detalle en solicitud_insumo.
 *       6. Hace commit si todo sale bien, o rollback si cualquier paso falla.
 *     Lanza Error con statusCode 400 si algun insumo no existe o su stock
 *     es insuficiente, para que el controlador retorne 400 en lugar de 500.
 *
 *   getByEmpleado(id_empleado)
 *     Retorna el historial de solicitudes de un empleado con los nombres de
 *     los insumos concatenados, total de piezas y total de items distintos.
 *     Ordenado del mas reciente al mas antiguo.
 *
 *   getById(id_solicitud)
 *     Retorna el encabezado de la solicitud con datos del empleado y departamento,
 *     mas el arreglo de detalle con cada insumo, su cantidad y datos del insumo.
 *     Retorna null si la solicitud no existe.
 *
 *   getAll({ limit, offset })
 *     Retorna todas las solicitudes paginadas usando SQL_CALC_FOUND_ROWS para
 *     obtener el total sin ejecutar una segunda consulta SELECT COUNT(*).
 *
 *   actualizarEstatus(id_solicitud, estatus)
 *     Actualiza el estatus de una solicitud validando que el valor pertenezca
 *     al conjunto de estatus permitidos (En proceso, Aceptado, Rechazado).
 *     La cancelación del solicitante (cancelar()) queda como Rechazado en v2.
 *     No descuenta stock; eso lo hace el controlador en una transaccion propia.
 *     Retorna true si se afecto al menos un registro.
 *
 * @module server/services/solicitud
 * @requires ../config/db.js
 * @requires ../utils/helpers.js
 * @exports Solicitud (default)
 */
import pool from '../config/db.js';
import { generarFolio } from '../utils/helpers.js';

const Solicitud = {
  crear: async ({ prioridad, id_empleado, insumos, observaciones_generales = null }) => {
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();

      // Folio con prefijo SOL-: SOL-YYYYMM-NNNN (ej. SOL-202611-0001).
      // SAL- queda reservado para las salidas internas manuales; el frontend
      // (HistorialInsumos, SolicitudInsumo) distingue ambos por el prefijo.
      const folio = await generarFolio(conn, "solicitud", "folio_solicitud", "SOL");

      // Observaciones generales de la solicitud: un único texto para toda la
      // solicitud, guardado en el encabezado (solicitud.observacion). No se
      // replica ni se exige en cada insumo del detalle.
      const observacion = String(observaciones_generales ?? "").trim() || null;

      const [result] = await conn.query(
        `INSERT INTO solicitud (folio_solicitud, prioridad, id_empleado, observacion) VALUES (?, ?, ?, ?)`,
        [folio, prioridad, id_empleado, observacion]
      );
      const id_solicitud = result.insertId;

      // 1) Validar que todos los insumos existen y tienen stock suficiente.
      //    IMPORTANTE: crear la solicitud NO descuenta stock; el descuento ocurre
      //    solo cuando un administrador la acepta (ver aceptarSolicitud).
      //    Un mismo insumo puede venir en varios renglones: se valida la SUMA,
      //    no cada renglon por separado (antes 2 renglones de 3 pasaban con stock 3).
      const totalPorInsumo = new Map();
      for (const { id_insumo, cantidad } of insumos)
        totalPorInsumo.set(id_insumo, (totalPorInsumo.get(id_insumo) || 0) + cantidad);
      for (const [id_insumo, cantidad] of totalPorInsumo) {
        const [[insumo]] = await conn.query(
          "SELECT id_insumo, nombre, stock, activo FROM insumo WHERE id_insumo = ? LIMIT 1 FOR UPDATE",
          [id_insumo]
        );
        if (!insumo) {
          const err = new Error(`El insumo con id ${id_insumo} no existe`);
          err.statusCode = 400;
          throw err;
        }
        if (Number(insumo.activo) === 0) {
          const err = new Error(`El insumo "${insumo.nombre}" está inhabilitado`);
          err.statusCode = 400;
          throw err;
        }
        if (insumo.stock < cantidad) {
          const err = new Error(`Stock insuficiente para "${insumo.nombre}": disponible ${insumo.stock}, solicitado ${cantidad}`);
          err.statusCode = 400;
          throw err;
        }
      }

      // 2) Insertar el detalle. El comentario por insumo es opcional: solo se
      //    guarda si el empleado escribió una nota para ese renglón en
      //    particular; de lo contrario queda NULL.
      for (const { id_insumo, cantidad, descripcion: descItem } of insumos) {
        const just = String(descItem ?? "").trim() || null;
        await conn.query(
          `INSERT INTO solicitud_insumo (id_solicitud, id_insumo, cantidad, descripcion)
           VALUES (?, ?, ?, ?)`,
          [id_solicitud, id_insumo, cantidad, just]
        );
      }

      await conn.commit();
      return { id_solicitud, folio_solicitud: folio, observacion };
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  },

  getByEmpleado: async (id_empleado, { limit = 50, offset = 0 } = {}) => {
    const [[{ total }]] = await pool.query(
      `SELECT COUNT(*) AS total FROM solicitud WHERE id_empleado = ?`,
      [id_empleado]
    );
    const [rows] = await pool.query(
      `SELECT s.id_solicitud, s.folio_solicitud, s.fecha, s.estatus, s.prioridad,
              IFNULL(CONCAT(e.nombre,' ',e.ap_paterno),'[Empleado eliminado]') AS nombre_empleado,
              d.nombre_departamento,
              su.nombre_sucursal,
              GROUP_CONCAT(i.nombre ORDER BY i.nombre SEPARATOR ', ') AS insumos_nombres,
              SUM(si.cantidad) AS total_piezas,
              COUNT(si.id_solicitud_insumo) AS total_insumos
       FROM solicitud s
       LEFT JOIN empleado e          ON s.id_empleado    = e.id_empleado
       LEFT JOIN departamento d      ON e.id_departamento = d.id_departamento
       LEFT JOIN sucursal su         ON e.id_sucursal    = su.id_sucursal
       LEFT JOIN solicitud_insumo si ON s.id_solicitud   = si.id_solicitud
       LEFT JOIN insumo i            ON si.id_insumo     = i.id_insumo
       WHERE s.id_empleado = ?
       GROUP BY s.id_solicitud
       ORDER BY s.fecha DESC
       LIMIT ? OFFSET ?`,
      [id_empleado, limit, offset]
    );
    return { rows, total };
  },

  getById: async (id_solicitud) => {
    const [[solicitud]] = await pool.query(
      `SELECT s.id_solicitud, s.folio_solicitud, s.fecha, s.estatus, s.prioridad,
              s.id_empleado, s.fecha_atencion,
              s.id_sucursal_origen, s.id_sucursal_destino,
              s.observacion, s.observacion_por, s.observacion_fecha,
              IFNULL(CONCAT(obs.nombre,' ',obs.ap_paterno),'') AS observacion_autor,
              so.nombre_sucursal AS nombre_sucursal_origen,
              sd.nombre_sucursal AS nombre_sucursal_destino,
              IFNULL(CONCAT(e.nombre,' ',e.ap_paterno,' ',IFNULL(e.ap_materno,'')),'[Empleado eliminado]') AS nombre_empleado,
              e.id_sucursal AS id_sucursal_empleado,
              d.nombre_departamento,
              su.nombre_sucursal,
              di.nombre_direccion AS direccion
       FROM solicitud s
       LEFT JOIN empleado e     ON s.id_empleado          = e.id_empleado
       LEFT JOIN departamento d ON e.id_departamento      = d.id_departamento
       LEFT JOIN sucursal su    ON e.id_sucursal          = su.id_sucursal
       LEFT JOIN direccion di   ON e.id_direccion         = di.id_direccion
       LEFT JOIN sucursal so    ON s.id_sucursal_origen   = so.id_sucursal
       LEFT JOIN sucursal sd    ON s.id_sucursal_destino  = sd.id_sucursal
       LEFT JOIN empleado obs   ON s.observacion_por     = obs.id_empleado
       WHERE s.id_solicitud = ?`,
      [id_solicitud]
    );
    if (!solicitud) return null;
    const [detalle] = await pool.query(
      `SELECT si.id_solicitud_insumo,
              si.cantidad,
              si.cantidad AS cantidad_solicitada,
              si.cantidad_aprobada,
              si.aprobado,
              si.descripcion AS justificacion,
              i.id_insumo, IFNULL(i.nombre,'[Insumo eliminado]') AS nombre,
              i.marca, i.modelo, i.num_serie, IFNULL(i.stock,0) AS stock, i.estado,
              i.imagen_url, i.descripcion, i.id_categoria,
              c.nombre_categoria
       FROM solicitud_insumo si
       LEFT JOIN insumo i ON si.id_insumo = i.id_insumo
       LEFT JOIN categoria c ON i.id_categoria = c.id_categoria
       WHERE si.id_solicitud = ?`,
      [id_solicitud]
    );
    // justificacion = texto que el usuario escribió al crear la solicitud.
    // Se guarda por item (solicitud_insumo.descripcion); el formulario repite el
    // mismo texto en todos los insumos, asi que se exponen ambas vistas:
    //   detalle[].justificacion -> texto de ese item
    //   justificacion           -> texto unico de la solicitud (null si no hay)
    const textosJustificacion = [...new Set(
      detalle.map(d => (d.justificacion ?? "").trim()).filter(Boolean)
    )];
    // cantidad        -> lo que el empleado PIDIO (nunca se modifica)
    // cantidad_aprobada -> lo que el admin ACETO entregar (null = sin revisar)
    // cantidad_a_entregar -> cantidad practica: 0 en items negados, la aprobada
    //                       en items aprobados, la solicitada si aun no se revisa.
    detalle.forEach(d => {
      d.cantidad_a_entregar = d.aprobado === null || d.aprobado === undefined
        ? d.cantidad
        : (d.aprobado === 1 || d.aprobado === true)
          ? (d.cantidad_aprobada ?? d.cantidad)
          : 0;
    });
    // Quien entrego/acepto el material: al aceptar la solicitud se genera un
    // movimiento de salida cuyo id_empleado es el soporte tecnico (o admin)
    // que la acepto. La tabla solicitud no guarda ese dato de forma directa.
    const [[entrega]] = await pool.query(
      `SELECT TRIM(CONCAT(IFNULL(e.nombre,''), ' ', IFNULL(e.ap_paterno,''), ' ', IFNULL(e.ap_materno,''))) AS nombre
       FROM movimiento_inventario m
       LEFT JOIN empleado e ON m.id_empleado = e.id_empleado
       WHERE m.id_solicitud = ? AND m.tipo = 'Salida'
       ORDER BY m.fecha ASC
       LIMIT 1`,
      [id_solicitud]
    );

    return {
      ...solicitud,
      detalle,
      justificacion: textosJustificacion[0] ?? null,
      quien_entrega: (entrega?.nombre ?? "").trim() || null,
    };
  },

  getAll: async ({ limit = 100, offset = 0, estatus, prioridad, empleado, busqueda, area, sucursal, fecha_inicio, fecha_fin } = {}) => {
    // Nombre completo del empleado (nombre + ap. paterno + ap. materno)
    // normalizado: el filtro de usuario es texto libre (match parcial), así
    // que se usa LIKE para que "matt", "garay" o el nombre completo coincidan.
    const NOMBRE_EMP = "REGEXP_REPLACE(TRIM(CONCAT(IFNULL(e.nombre,''),' ',IFNULL(e.ap_paterno,''),' ',IFNULL(e.ap_materno,''))), ' +', ' ')";
    const where = [];
    const params = [];
    if (estatus)              { where.push("s.estatus = ?");                                                                                                params.push(estatus); }
    if (prioridad)            { where.push("s.prioridad = ?");                                                                                              params.push(prioridad); }
    if (empleado)             { where.push(`(${NOMBRE_EMP} LIKE ?)`);                                                       params.push(`%${String(empleado).replace(/\s+/g, ' ').trim()}%`); }
    if (busqueda)             { where.push(`(${NOMBRE_EMP} LIKE ? OR s.folio_solicitud LIKE ?)`);                           params.push(`%${busqueda}%`, `%${busqueda}%`); }
    if (area)                 { where.push("d.nombre_departamento = ?");                                                                                    params.push(area); }
    if (sucursal)             { where.push("su.nombre_sucursal = ?");                                                                                       params.push(sucursal); }
    if (fecha_inicio) { where.push("DATE(s.fecha) >= ?"); params.push(fecha_inicio); }
    if (fecha_fin)    { where.push("DATE(s.fecha) <= ?"); params.push(fecha_fin); }
    const whereSQL = where.length ? `WHERE ${where.join(" AND ")}` : "";

    const [[{ total }]] = await pool.query(
      `SELECT COUNT(DISTINCT s.id_solicitud) AS total
       FROM solicitud s
       LEFT JOIN empleado e     ON s.id_empleado      = e.id_empleado
       LEFT JOIN departamento d ON e.id_departamento  = d.id_departamento
       LEFT JOIN sucursal su    ON e.id_sucursal      = su.id_sucursal
       ${whereSQL}`,
      params
    );
    const [rows] = await pool.query(
      `SELECT s.id_solicitud, s.folio_solicitud, s.fecha, s.estatus, s.prioridad,
              IFNULL(CONCAT(e.nombre,' ',e.ap_paterno,' ',IFNULL(e.ap_materno,'')),'[Empleado eliminado]') AS nombre_empleado,
              d.nombre_departamento,
              su.nombre_sucursal,
              di.nombre_direccion AS direccion,
              COUNT(si.id_solicitud_insumo) AS total_insumos,
              SUM(si.cantidad) AS total_piezas,
              COALESCE(SUM(CASE WHEN si.aprobado = 1 THEN COALESCE(si.cantidad_aprobada, si.cantidad, 0) ELSE 0 END), 0) AS total_autorizadas,
              COALESCE(SUM(CASE WHEN si.aprobado = 1 THEN 1 ELSE 0 END), 0) AS insumos_autorizados,
              GROUP_CONCAT(i.nombre ORDER BY i.nombre SEPARATOR ', ') AS insumos_nombres
       FROM solicitud s
       LEFT JOIN empleado e     ON s.id_empleado      = e.id_empleado
       LEFT JOIN departamento d ON e.id_departamento  = d.id_departamento
       LEFT JOIN sucursal su    ON e.id_sucursal      = su.id_sucursal
       LEFT JOIN direccion di   ON e.id_direccion     = di.id_direccion
       LEFT JOIN solicitud_insumo si ON s.id_solicitud     = si.id_solicitud
       LEFT JOIN insumo i            ON si.id_insumo       = i.id_insumo
       ${whereSQL}
       GROUP BY s.id_solicitud
       ORDER BY s.fecha DESC
       LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );
    return { rows, total };
  },

  // Métricas del Historial de Insumos: solicitudes (SOL-) + salidas internas
  // (SAL-). Una salida interna ya se entregó al registrarse, así que cuenta
  // como resuelta. Se devuelven también los nombres que usa la pantalla
  // (pendientes / resueltos) además de los originales.
  getMetricas: async () => {
    const [[row]] = await pool.query(
      `SELECT
         COUNT(*)                      AS total,
         SUM(origen = 'SOL')           AS total_solicitudes,
         SUM(origen = 'SAL')           AS salidas_internas,
         SUM(estatus = 'En proceso')   AS en_proceso,
         SUM(estatus = 'Aceptado')     AS aceptados,
         SUM(estatus = 'Entregado')    AS entregados,
         SUM(estatus = 'Rechazado')    AS rechazados,
         SUM(prioridad = 'Urgente')    AS p_urgente,
         SUM(prioridad = 'Alta')       AS p_alta,
         SUM(prioridad = 'Media')      AS p_media,
         SUM(prioridad = 'Baja')       AS p_baja
       FROM (
         SELECT 'SOL' AS origen, estatus, prioridad FROM solicitud
         UNION ALL
         SELECT 'SAL', 'Entregado', prioridad FROM salida_interna WHERE estatus = 'Activa'
       ) t`
    );
    const n = (v) => Number(v) || 0;
    const m = Object.fromEntries(Object.entries(row || {}).map(([k, v]) => [k, n(v)]));
    m.pendientes = m.en_proceso;
    m.resueltos  = m.aceptados + m.entregados;
    return m;
  },

  /**
   * Cancelación del propio solicitante: solo si es suya y sigue "En proceso" (atómico).
   * v2: solicitud.estatus no admite 'Cancelado' (solo En proceso / Aceptado / Rechazado),
   * así que la cancelación queda como 'Rechazado' con la observación del solicitante.
   */
  cancelar: async (id_solicitud, id_empleado) => {
    const [r] = await pool.query(
      `UPDATE solicitud
          SET estatus = 'Rechazado', fecha_atencion = NOW(),
              observacion = 'Cancelada por el solicitante', observacion_por = ?, observacion_fecha = NOW()
        WHERE id_solicitud = ? AND id_empleado = ? AND estatus = 'En proceso'`,
      [id_empleado, id_solicitud, id_empleado]
    );
    return r.affectedRows > 0;
  },

  /** Cambia el estatus; con `motivo` (rechazo) lo guarda como observación en el mismo UPDATE. */
  actualizarEstatus: async (id_solicitud, estatus, { motivo, id_empleado } = {}) => {
    const PERMITIDOS = new Set(["En proceso", "Aceptado", "Rechazado"]);
    if (!PERMITIDOS.has(estatus)) throw new Error("Estatus no válido");
    // Al cerrar la solicitud se sella la fecha de atencion (para la hoja impresa).
    // La condicion de estatus hace el cambio atomico: si otra peticion la
    // acepto/rechazo entre la lectura del controlador y este UPDATE, no se
    // pisa (antes un rechazo podia sobreescribir una solicitud ya Aceptada
    // cuyo stock ya se habia descontado).
    const [result] = await pool.query(
      `UPDATE solicitud
          SET estatus = ?
              ${estatus === "En proceso" ? "" : ", fecha_atencion = NOW()"}
              ${motivo ? ", observacion = ?, observacion_por = ?, observacion_fecha = NOW()" : ""}
        WHERE id_solicitud = ?
          AND estatus = 'En proceso'`,
      motivo ? [estatus, motivo.slice(0, 500), id_empleado ?? null, id_solicitud] : [estatus, id_solicitud]
    );
    return result.affectedRows > 0;
  },

  // Guarda la ruta del material: sucursal de donde sale y a donde va.
  // Ambos ids deben existir en `sucursal`; el controlador valida que sean distintos.
  actualizarRuta: async (id_solicitud, { id_sucursal_origen, id_sucursal_destino }) => {
    const [result] = await pool.query(
      `UPDATE solicitud
          SET id_sucursal_origen  = COALESCE(?, id_sucursal_origen),
              id_sucursal_destino = COALESCE(?, id_sucursal_destino)
        WHERE id_solicitud = ?`,
      [id_sucursal_origen ?? null, id_sucursal_destino ?? null, id_solicitud]
    );
    return result.affectedRows > 0;
  },

  // Guarda la cantidad aceptada de cada ítem (0 = negado). `aprobado` es una
  // columna calculada desde cantidad_aprobada (migración 006): no se escribe.
  aprobarItems: async (id_solicitud, items) => {
    // items: [{ id_solicitud_insumo, aprobado: 0|1, cantidad_aprobada: int|null }]
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      for (const { id_solicitud_insumo, aprobado, cantidad_aprobada } of items) {
        const esAprobado = aprobado ? 1 : 0;
        // En items aprobados se guarda la cantidad aceptada (o NULL si no se cambi6).
        // En items negados se registra 0 para que la hoja muestre "0 de N".
        const cantidad = esAprobado === 1 ? (cantidad_aprobada ?? null) : 0;
        await conn.query(
          `UPDATE solicitud_insumo
              SET cantidad_aprobada = IF(? = 1, COALESCE(?, NULLIF(cantidad_aprobada, 0), cantidad), 0)
            WHERE id_solicitud_insumo = ? AND id_solicitud = ?`,
          [esAprobado, cantidad, id_solicitud_insumo, id_solicitud]
        );
      }
      await conn.commit();
      return true;
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  },

  /**
   * Solicitudes "En proceso" paginadas (listado del Tablero del administrador).
   * @param {number} limit
   * @param {number} offset
   * @returns {Promise<{rows: Array, total: number}>}
   */
  getPendientesPaginado: async (limit, offset) => {
    const [[{ total }]] = await pool.query(
      `SELECT COUNT(DISTINCT s.id_solicitud) AS total
       FROM solicitud s
       WHERE s.estatus = 'En proceso'`
    );
    const [rows] = await pool.query(
      `SELECT s.id_solicitud, s.folio_solicitud, s.fecha, s.estatus, s.prioridad,
              IFNULL(CONCAT(e.nombre,' ',e.ap_paterno,' ',IFNULL(e.ap_materno,'')),'[Empleado eliminado]') AS nombre_empleado,
              d.nombre_departamento,
              di.nombre_direccion AS direccion,
              COUNT(si.id_solicitud_insumo) AS total_insumos,
              GROUP_CONCAT(i.nombre ORDER BY i.nombre SEPARATOR ', ') AS insumos_nombres
       FROM solicitud s
       LEFT JOIN empleado e     ON s.id_empleado     = e.id_empleado
       LEFT JOIN departamento d ON e.id_departamento = d.id_departamento
       LEFT JOIN direccion di   ON e.id_direccion    = di.id_direccion
       LEFT JOIN solicitud_insumo si ON s.id_solicitud = si.id_solicitud
       LEFT JOIN insumo i            ON si.id_insumo   = i.id_insumo
       WHERE s.estatus = 'En proceso'
       GROUP BY s.id_solicitud
       ORDER BY FIELD(s.prioridad,'Urgente','Alta','Media','Baja'), s.fecha ASC
       LIMIT ? OFFSET ?`,
      [limit, offset]
    );
    return { rows, total };
  },

  /**
   * Reporte de solicitudes con insumos agregados en un rango de fechas.
   * @param {string} fecha_inicio  YYYY-MM-DD (validado por el controlador)
   * @param {string} fecha_fin     YYYY-MM-DD (validado por el controlador)
   * @returns {Promise<Array>}
   */
  getReporteRango: async (fecha_inicio, fecha_fin) => {
    const [rows] = await pool.query(
      `SELECT s.id_solicitud, s.folio_solicitud, s.fecha, s.estatus, s.prioridad,
              TRIM(CONCAT(e.nombre,' ',e.ap_paterno,' ',IFNULL(e.ap_materno,''))) AS nombre_empleado,
              d.nombre_departamento,
              di.nombre_direccion AS direccion,
              su.nombre_sucursal,
              so.nombre_sucursal AS nombre_sucursal_origen,
              sd.nombre_sucursal AS nombre_sucursal_destino,
              COUNT(si.id_solicitud_insumo) AS total_insumos,
              SUM(si.cantidad) AS total_piezas,
              GROUP_CONCAT(CONCAT(i.nombre,' x',si.cantidad) ORDER BY i.nombre SEPARATOR ', ') AS detalle_insumos,
              GROUP_CONCAT(CONCAT(i.nombre,'|',si.cantidad,'|',IFNULL(si.aprobado,1),'|',IFNULL(i.imagen_url,'')) ORDER BY i.nombre SEPARATOR ';;') AS items_detalle
       FROM solicitud s
       JOIN empleado e          ON s.id_empleado     = e.id_empleado
       LEFT JOIN departamento d ON e.id_departamento = d.id_departamento
       LEFT JOIN direccion di   ON e.id_direccion    = di.id_direccion
       LEFT JOIN sucursal su    ON e.id_sucursal     = su.id_sucursal
       LEFT JOIN sucursal so    ON s.id_sucursal_origen  = so.id_sucursal
       LEFT JOIN sucursal sd    ON s.id_sucursal_destino = sd.id_sucursal
       JOIN solicitud_insumo si ON s.id_solicitud    = si.id_solicitud
       JOIN insumo i            ON si.id_insumo      = i.id_insumo
       WHERE DATE(s.fecha) BETWEEN ? AND ?
       GROUP BY s.id_solicitud
       ORDER BY s.fecha DESC`,
      [fecha_inicio, fecha_fin]
    );
    return rows;
  },

};

export default Solicitud;

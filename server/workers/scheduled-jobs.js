/**
 * scheduled-jobs.js
 *
 * Modulo que inicia y gestiona todos los trabajos periodicos en segundo plano
 * del servidor. Se invoca una sola vez desde server.js al arrancar, recibiendo
 * la instancia de Socket.io para poder emitir eventos en tiempo real.
 *
 * Trabajos registrados:
 *
 * 1. Alertas SLA (cada 30 minutos)
 *    Busca tickets en estado "En proceso" que llevan mas de 2790 minutos
 *    abiertos (equivalente a ~46.5 horas, anticipando el vencimiento a las 48h).
 *    Calcula el tiempo restante y emite el evento "ticket:sla_warning" a la
 *    sala "admins" por Socket.io. Usa el Set slaAlertados para no emitir la
 *    misma alerta mas de una vez por ticket dentro de su ciclo de vida.
 *
 * 2. (Retirado) Ya no se cierran tickets solos a las 48 h: se marcaban como
 *    "No Resuelto" sin que nadie los viera. Quedan los avisos 1 y 5.
 *
 * 3. Limpieza de sesiones huerfanas (cada hora)
 *    Cierra registros de historial_acceso que tienen mas de 12 horas sin
 *    fecha de salida. Esto ocurre cuando el navegador se cierra abruptamente
 *    sin que el logout llegue al servidor.
 *
 * 4. Alertas de stock critico (cada hora)
 *    Busca insumos con 5 o menos unidades en stock y emite el evento
 *    "insumo:stock_critico" a los admins por cada uno no alertado previamente.
 *    Usa el Set stockAlertados para no repetir alertas del mismo insumo.
 *
 * 5. Tickets sin atender en 24 horas (cada hora)
 *    Busca tickets en proceso sin tecnico asignado que llevan mas de 24 horas
 *    creados y emite el evento "ticket:sin_atender" a los admins.
 *    Usa el Set sinAtenderAlertados para evitar alertas repetidas.
 *
 * 6. Entradas de inventario a Zoho Sheets (1 min después de arrancar y luego cada 10 min)
 *    Copia a la pestaña "Entradas de insumos" las entradas que aún no estén.
 *    Solo corre si hay credenciales de Zoho en el entorno.
 *
 * Todos los intervalos usan .unref() para que no impidan el cierre
 * natural del proceso de Node.js cuando se recibe una senal de terminacion.
 * Los Sets de deduplicacion provienen de alertState.js y sobreviven reinicios.
 *
 * @module server/workers/scheduled-jobs
 * @requires ../config/db.js
 * @requires ./alert-state.js
 * @exports getStockEnviadoHoy
 * @exports iniciarWorkers
 */
import pool   from '../config/db.js';
import { crearSetsPersistentes } from './alert-state.js';
import { insumosConStockCritico } from '../services/alertas-stock.js';
import { sincronizarEntradas, sincronizarAjustes, sincronizarSalidas, sincronizarCuadre } from '../services/sheets-inventario.js';
import { procesarCierres } from '../services/cierre-tickets.js';
import { sincronizarSeguimiento } from '../services/sheets-seguimiento.js';
import { hayCredenciales } from '../services/zoho-sheets.js';

// stockEnviadoHoy se inicializa al llamar iniciarWorkers()
let _stockEnviadoHoy = null;
export function getStockEnviadoHoy() { return _stockEnviadoHoy; }

export function iniciarWorkers(io) {
  const { slaAlertados, sinAtenderAlertados, stockAlertados, stockEnviadoHoy } = crearSetsPersistentes();
  _stockEnviadoHoy = stockEnviadoHoy;

  // Guard de solapamiento: evita que una ejecución lenta se superponga con la siguiente
  let corriendo = { sla: false, sesiones: false, sinAtender: false, stock: false };

  // -- Alertas SLA: tickets próximos a vencer (~46.5h) ------------
  const ivSLA = setInterval(async () => {
    if (corriendo.sla) return;
    corriendo.sla = true;
    try {
      const [proximos] = await pool.query(
        `SELECT t.id_ticket, t.folio_ticket, t.titulo, t.prioridad,
                t.fecha_subido,
                TIMESTAMPDIFF(MINUTE, t.fecha_subido, NOW()) AS minutos_abierto
         FROM ticket t
         WHERE t.estatus = 'En proceso'
         AND TIMESTAMPDIFF(MINUTE, t.fecha_subido, NOW()) >= 2790`
      );

      // Limpiar del Set tickets ya cerrados
      const activosIds = new Set(proximos.map(t => t.id_ticket));
      for (const id of slaAlertados) {
        if (!activosIds.has(id)) slaAlertados.delete(id);
      }

      const nuevos = proximos.filter(t => !slaAlertados.has(t.id_ticket));
      if (nuevos.length === 0) return;

      for (const t of nuevos) {
        const minutosRestantes = 2880 - t.minutos_abierto;
        const horas = Math.floor(minutosRestantes / 60);
        const mins  = minutosRestantes % 60;
        try {
          io.to("admins").emit("ticket:sla_warning", {
            id_ticket:       t.id_ticket,
            folio_ticket:    t.folio_ticket,
            titulo:          t.titulo,
            prioridad:       t.prioridad,
            tiempo_restante: horas > 0 ? `${horas}h ${mins}m` : `${mins} min`,
            fecha_subido:    t.fecha_subido,
            mensaje:         `Advertencia: El ticket #${t.folio_ticket} está próximo a superar el SLA.`,
          });
          slaAlertados.add(t.id_ticket);
        } catch (emitErr) {
          console.error("[SLA emit]", emitErr.message);
        }
      }

    } catch (err) {
      console.error("Error verificando SLA:", err.message);
    } finally {
      corriendo.sla = false;
    }
  }, 30 * 60 * 1000);
  ivSLA.unref();

  // -- Limpieza periódica de sesiones huérfanas ----------------
  const ivSesiones = setInterval(async () => {
    if (corriendo.sesiones) return;
    corriendo.sesiones = true;
    try {
      await pool.query(
        `UPDATE historial_acceso
         SET fecha_salida = NOW()
         WHERE fecha_salida IS NULL
         AND fecha_entrada < DATE_SUB(NOW(), INTERVAL 12 HOUR)`
      );
      await pool.query(
        `DELETE FROM historial_acceso
         WHERE fecha_salida IS NOT NULL
         AND fecha_entrada < DATE_SUB(NOW(), INTERVAL 90 DAY)`
      );
      /* `token_revocado` ya no existe: la invalidacion corre con
         `empleado.token_version`, que no necesita purgarse. */
    } catch (err) {
      console.error("[sesiones]", err.message);
    } finally {
      corriendo.sesiones = false;
    }
  }, 60 * 60 * 1000);
  ivSesiones.unref();

  // -- Alertas de stock crítico: 1 vez al día a todos los admins ----
  // Resetea el set cada ciclo para que los insumos vuelvan a alertarse al día siguiente.
  const ivStock = setInterval(async () => {
    if (corriendo.stock) return;
    corriendo.stock = true;
    try {
      stockAlertados.clear(); // nuevo día → permitir re-emisión
      const criticos = await insumosConStockCritico(pool);
      if (criticos.length === 0) return;
      criticos.forEach(ins => {
        io.to("admins").emit("insumo:stock_critico", {
          id_insumo:  ins.id_insumo,
          nombre:     ins.nombre,
          stock:      ins.stock,
          nivel:      ins.stock === 0 ? "agotado" : "bajo",
          imagen_url: ins.imagen_url || null,
        });
        stockAlertados.add(ins.id_insumo);
      });
    } catch (err) {
      console.error("[stock crítico]", err.message);
    } finally {
      corriendo.stock = false;
    }
  }, 24 * 60 * 60 * 1000); // cada 24 horas
  ivStock.unref();

  // -- Tickets sin atender en 24h: recordatorio al admin -------
  const ivSinAtender = setInterval(async () => {
    if (corriendo.sinAtender) return;
    corriendo.sinAtender = true;
    try {
      const [pendientes] = await pool.query(
        `SELECT id_ticket, folio_ticket, titulo, prioridad, fecha_subido
         FROM ticket
         WHERE estatus = 'En proceso'
         AND id_tecnico IS NULL
         AND TIMESTAMPDIFF(HOUR, fecha_subido, NOW()) >= 24`
      );
      const pendientesIds = new Set(pendientes.map(t => t.id_ticket));
      for (const id of sinAtenderAlertados) {
        if (!pendientesIds.has(id)) sinAtenderAlertados.delete(id);
      }
      const nuevos = pendientes.filter(t => !sinAtenderAlertados.has(t.id_ticket));
      if (nuevos.length === 0) return;
      nuevos.forEach(t => {
        io.to("admins").emit("ticket:sin_atender", {
          id_ticket:    t.id_ticket,
          folio_ticket: t.folio_ticket,
          titulo:       t.titulo,
          prioridad:    t.prioridad,
          horas:        Math.floor((Date.now() - new Date(t.fecha_subido)) / 3600000),
        });
        sinAtenderAlertados.add(t.id_ticket);
      });

    } catch (err) {
      console.error("Error verificando tickets sin atender:", err.message);
    } finally {
      corriendo.sinAtender = false;
    }
  }, 60 * 60 * 1000);
  ivSinAtender.unref();

  // -- Entradas de inventario a Zoho Sheets (cada 10 min) -----------
  // Agrega solo las entradas que faltan en la hoja (por ID movimiento), así que
  // un intento fallido se recupera solo en el siguiente ciclo sin duplicar filas.
  // La sincronización es en cadena, por lo que no se traslapa con la de un alta.
  if (hayCredenciales()) {
    const sincronizarSheet = async () => {
      await sincronizarEntradas().catch((err) => console.error("[sheets entradas]", err.message));
      await sincronizarAjustes().catch((err) => console.error("[sheets ajustes]", err.message));
      await sincronizarSalidas().catch((err) => console.error("[sheets salidas]", err.message));
      await sincronizarCuadre().catch((err) => console.error("[sheets cuadre]", err.message));
      const seguimiento = await sincronizarSeguimiento().catch((err) => ({ error: err.message }));
      for (const [nombre, r] of Object.entries(seguimiento))
        if (r?.error) console.error(`[sheets ${nombre}]`, r.error);
    };
    const arranque = setTimeout(sincronizarSheet, 60 * 1000);
    arranque.unref();
    const ivSheets = setInterval(sincronizarSheet, 10 * 60 * 1000);
    ivSheets.unref();
  }

  // -- Cierre automático de tickets resueltos (cada 10 min) -----------
  // Día 3 después de resolver: aviso por correo. Día 4: cierre si el empleado no reabrió ni calificó.
  {
    const ivCierres = setInterval(async () => {
      try {
        const r = await procesarCierres();
        if (r.avisos.avisos || r.cierres.cerrados)
          console.log(`[cierre tickets] avisos: ${r.avisos.avisos}, cerrados: ${r.cierres.cerrados}`);
      } catch (err) {
        console.error("[cierre tickets]", err.message);
      }
    }, 10 * 60 * 1000);
    ivCierres.unref();
  }

}

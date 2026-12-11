/**
 * asistente-routes.js — Asistente de pasos para resolver problemas.
 *
 *   POST /api/asistente/pasos   body: { problema, historial? }   (autenticado)
 *     historial: [{ rol: "usuario" | "asistente", texto }], solo contexto de la conversación
 *   Respuesta: { pasos, generico, fuentes: [{ id, titulo, tipo }] }
 *   Si pide crear un ticket: { tipo: "ticket", borrador: { titulo, descripcion, prioridad, id_categoria }, categorias }
 *   (no crea nada: la persona confirma con POST /api/tickets)
 *   Si pide un insumo claro: { tipo: "solicitud", id_empleado, borrador: { prioridad, observaciones_generales, insumos: [{ id_insumo, nombre, marca, modelo, stock, cantidad, ajustada }] } }
 *   (no crea nada: la persona confirma con POST /api/solicitudes)
 *
 * @module server/routes/asistente-routes
 * @exports router (default)
 */
import { Router } from "express";
import { requireAuth } from '../middlewares/auth-middleware.js';
import { csrfProtection } from '../middlewares/security.js';
import { pasosParaProblema, borradorTicket, borradorSolicitud, respuestaDeCatalogo, ticketsAbiertosDe } from '../services/asistente.js';
import { esPeticionDeTicket, esPeticionDeSolicitud, esPreguntaDeCatalogo, dentroDeLimite, ticketAbiertoSimilar } from '../utils/asistente-texto.js';
import { crearTicketDesdeAsistente, crearSolicitudDesdeAsistente } from '../services/asistente-acciones.js';

const router = Router();
router.use(csrfProtection);
router.use(requireAuth);

const MAX_PROBLEMA = 500;

// Respuesta del chat cuando el asistente ya creó el registro: texto, sin tarjeta.
const respuestaCreada = (texto) => ({
  pasos: texto, generico: false, fuentes: [], manuales: [],
  usaInventario: false, usaCatalogo: false, usaRegistros: false, destino: "ninguno",
});

router.post("/pasos", async (req, res) => {
  const problema = String(req.body?.problema ?? "").trim();
  if (problema.length < 5) return res.status(400).json({ error: "Describe el problema con al menos 5 caracteres." });
  if (problema.length > MAX_PROBLEMA) return res.status(400).json({ error: `El texto no puede pasar de ${MAX_PROBLEMA} caracteres.` });
  const historial = Array.isArray(req.body?.historial) ? req.body.historial.slice(-20) : [];
  try {
    const esAdmin = req.usuario?.id_rol === 1;
    // "crea un ticket: ..." no pide pasos. La categoría sale de Gemini o del historial de tickets parecidos;
    // si hay categoría, el ticket se crea directo. Si no, la persona completa la tarjeta.
    if (esPeticionDeTicket(problema)) {
      if (esAdmin) return res.status(403).json({ error: "Los administradores no crean tickets: asígnalos desde Incidencias." });
      if (!dentroDeLimite(req.usuario?.id_empleado)) return res.status(429).json({ error: "Llegaste al límite de consultas por hora. Intenta más tarde." });
      const { borrador, categorias } = await borradorTicket(problema);
      if (borrador.id_categoria && borrador.titulo) {
        // Si ya tiene un ticket abierto por lo mismo, no se duplica: la tarjeta lo avisa y la persona decide.
        const repetido = ticketAbiertoSimilar(problema, await ticketsAbiertosDe(req.usuario.id_empleado), borrador.id_categoria);
        if (repetido) {
          return res.json({ tipo: "ticket", borrador, categorias, aviso: `Ya tienes el ticket ${repetido.folio_ticket} abierto por un problema parecido. Si es otro problema, confírmalo aquí.` });
        }
        try {
          const ticket = await crearTicketDesdeAsistente({
            titulo: borrador.titulo, descripcion: borrador.descripcion, prioridad: borrador.prioridad,
            id_categoria: borrador.id_categoria, id_empleado: req.usuario.id_empleado,
          });
          return res.json(respuestaCreada(`Listo: creé tu ticket ${ticket.folio_ticket} ("${borrador.titulo}", prioridad ${borrador.prioridad}). Soporte lo atenderá; puedes seguirlo en Mis tickets.`));
        } catch (err) {
          // Si la base no guardó el ticket, nada queda a medias: la persona reintenta desde la tarjeta.
          console.error("[asistente crear ticket]", err.message);
        }
      }
      return res.json({ tipo: "ticket", borrador, categorias });
    }
    // "necesito 2 toner xerox magenta": si hay un insumo claro y hay existencias, la solicitud se crea.
    // Se crea también si la persona ya pidió antes uno de varios insumos (el preferido). Con cantidad mayor
    // a lo disponible, o sin preferido claro, se propone en una tarjeta.
    // Los administradores no crean solicitudes: su pedido sigue por la respuesta normal.
    if (!esAdmin && esPeticionDeSolicitud(problema)) {
      const propuesta = await borradorSolicitud(problema, req.usuario?.id_empleado);
      if (propuesta) {
        const { preferido, ...resto } = propuesta;
        const { prioridad, observaciones_generales, insumos } = resto.borrador;
        const item = insumos.length === 1 ? insumos[0] : insumos.find(i => i.id_insumo === preferido);
        if (item && !item.ajustada) {
          try {
            const sol = await crearSolicitudDesdeAsistente({
              prioridad, id_empleado: req.usuario.id_empleado, observaciones_generales,
              insumos: [{ id_insumo: item.id_insumo, cantidad: item.cantidad }],
            });
            return res.json(respuestaCreada(`Listo: creé tu solicitud ${sol.folio_solicitud} de ${item.cantidad} × ${item.nombre} (prioridad ${prioridad}). Puedes seguirla en Mis solicitudes.`));
          } catch (err) {
            if (err.statusCode === 400 && /stock/i.test(err.message))
              return res.status(409).json({ error: "No hay existencias suficientes de ese insumo en este momento. Reduce la cantidad o intenta más tarde." });
            throw err;
          }
        }
        return res.json({ tipo: "solicitud", ...resto });
      }
    }
    // "¿de cuál hay?", "tintas epson, ¿cuál pedir?": la respuesta sale del catálogo, no de Gemini.
    if (esPreguntaDeCatalogo(problema) || esPeticionDeSolicitud(problema)) {
      const catalogo = await respuestaDeCatalogo(problema, esAdmin);
      if (catalogo) return res.json(catalogo);
    }
    const r = await pasosParaProblema(problema, req.usuario?.id_empleado, historial, { esAdmin });
    res.json(r);
  } catch (e) {
    const codigo = e.codigo || 500;
    if (codigo === 500) console.error("[asistente]", e.message);
    res.status(codigo).json({ error: codigo === 500 ? "No se pudieron generar los pasos. Intenta más tarde." : e.message });
  }
});

export default router;

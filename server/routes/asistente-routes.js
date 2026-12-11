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
import { pasosParaProblema, borradorTicket, borradorSolicitud, ticketsAbiertosDe, ticketsResueltosDe, insumoParaModelo, CONTACTOS_ODOO, describirInsumoDesdeFoto, insumosParecidos, resumenTicketsPendientes } from '../services/asistente.js';
import { esPeticionDeTicket, esPeticionDeSolicitud, dentroDeLimite, pideTinta, esRellenoVacio, preguntaPorCual, modeloEnTexto, mencionaOdoo, mencionaInsumo, esMensajeVago, esPedidoDescripcion, esPreguntaTicketsPendientes, ticketAbiertoSimilar, esSeguimientoDeFalla, elegirTicketParaReabrir, esSaludo, respuestaSaludo, historialSeguro, consultaConContexto, esVacio, esRellenar } from '../utils/asistente-texto.js';
import { crearTicketDesdeAsistente, crearSolicitudDesdeAsistente } from '../services/asistente-acciones.js';
import Ticket from '../services/ticket.js';
import { getIO } from '../config/socket-instance.js';
import { cache } from '../config/cache.js';

const router = Router();
router.use(csrfProtection);
router.use(requireAuth);

const MAX_PROBLEMA = 500;

// Respuesta del chat cuando el asistente ya creó el registro: texto, sin tarjeta.
// Respuesta corta que no pasa por Gemini: texto fijo o dato de la base, con su destino (botón de acción).
const respuestaRapida = (texto, destino = "ninguno") => ({
  pasos: texto, generico: false, fuentes: [], manuales: [],
  usaInventario: false, usaCatalogo: destino === "insumo", usaRegistros: false, destino,
});

const respuestaCreada = (texto) => ({
  pasos: texto, generico: false, fuentes: [], manuales: [],
  usaInventario: false, usaCatalogo: false, usaRegistros: false, destino: "ninguno",
});

// Foto opcional del problema (etiqueta, pantalla, luces). Se envía a Gemini y no se guarda.
const MIMES_FOTO = ["image/jpeg", "image/png", "image/webp"];
const MAX_FOTO_BASE64 = 1_400_000; // ~1 MB de imagen; el cliente la reduce antes de enviarla
const validarImagen = (img) => {
  if (!img) return null;
  const mime = String(img.mime ?? "");
  const datos = String(img.datos ?? "");
  if (!MIMES_FOTO.includes(mime) || !datos || datos.length > MAX_FOTO_BASE64) return null;
  if (!/^[A-Za-z0-9+/=]+$/.test(datos.slice(0, 200))) return null;
  return { mime, datos };
};

router.post("/pasos", async (req, res) => {
  const imagen = validarImagen(req.body?.imagen);
  if (req.body?.imagen && !imagen) return res.status(400).json({ error: "La foto debe ser JPEG, PNG o WEBP y pesar máximo 1 MB." });
  const problema = String(req.body?.problema ?? "").trim() || (imagen ? "Te envío una foto del problema." : "");
  // Un saludo ("hola", "buenos días") es válido aunque sea corto. Con foto, el texto puede faltar.
  if (!imagen && problema.length < 5 && !esSaludo(problema)) return res.status(400).json({ error: "Describe el problema con al menos 5 caracteres." });
  if (problema.length > MAX_PROBLEMA) return res.status(400).json({ error: `El texto no puede pasar de ${MAX_PROBLEMA} caracteres.` });
  const historial = Array.isArray(req.body?.historial) ? req.body.historial.slice(-20) : [];
  try {
    const esAdmin = req.usuario?.id_rol === 1;
    // Con foto, Gemini responde directo: las reglas de texto (saludo, tintas, modelos) no aplican.
    if (imagen) {
      // Administración: describir el insumo de la foto para el catálogo. Solo propone; guardar lo confirma el admin.
      if (esAdmin && esPedidoDescripcion(problema)) {
        if (!dentroDeLimite(req.usuario?.id_empleado)) return res.status(429).json({ error: "Llegaste al límite de consultas por hora. Intenta más tarde." });
        const borrador = await describirInsumoDesdeFoto(imagen, problema);
        const candidatos = await insumosParecidos(borrador);
        return res.json({ tipo: "descripcion", borrador, candidatos });
      }
      const r = await pasosParaProblema(problema, req.usuario?.id_empleado, historial, { esAdmin, imagen });
      return res.json(r);
    }
    if (esSaludo(problema)) return res.json(respuestaCreada(respuestaSaludo(problema, esAdmin)));
    // "sigue fallando": se reabre el ticket resuelto que corresponde. Si hay varios y no se distingue cuál,
    // se pide el folio. Sin tickets resueltos (o si ya no se pueden reabrir), sigue el flujo normal.
    if (!esAdmin && esSeguimientoDeFalla(problema)) {
      const resueltos = await ticketsResueltosDe(req.usuario.id_empleado);
      if (resueltos.length > 0) {
        const elegido = elegirTicketParaReabrir(problema, resueltos);
        if (!elegido) {
          const lista = resueltos.slice(0, 5).map(t => `${t.folio_ticket} (${t.titulo})`).join(", ");
          return res.json(respuestaCreada(`Tienes varios tickets resueltos: ${lista}. Escribe "sigue fallando" con el folio del que volvió a fallar, por ejemplo: sigue fallando ${resueltos[0].folio_ticket}.`));
        }
        const r = await Ticket.reabrir(elegido.id_ticket, req.usuario.id_empleado, problema);
        if (r.ok) {
          cache.del("metricas:dashboard");
          try {
            getIO().to("admins").emit("ticket:actualizado", {
              id_ticket: elegido.id_ticket, folio_ticket: elegido.folio_ticket, titulo: elegido.titulo,
              estatus: "En proceso", reabierto: true, id_actor: req.usuario.id_empleado,
            });
          } catch {}
          return res.json(respuestaCreada(`Listo: reabrí tu ticket ${elegido.folio_ticket}. Volvió a En proceso y soporte lo revisará; conserva todo el historial.`));
        }
      }
    }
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
    // Reglas de negocio, sin Gemini: Odoo va con sus contactos; las tintas las gestiona Soporte (ticket);
    // para rellenar o preguntar cuál corresponde, se busca el insumo exacto del modelo en el catálogo.
    if (mencionaOdoo(problema)) {
      // destino "odoo": el cliente arma el mensaje para Zoho Cliq (copiar y abrir), no se envía nada desde aquí.
      return res.json(respuestaRapida(`Lo de Odoo lo atienden ${CONTACTOS_ODOO}. Te preparé el mensaje: cópialo, ábrelo en Zoho Cliq y envíalo a cualquiera de los dos.`, "odoo"));
    }
    // Tóner o tinta: "rellenar" lo hace Soporte (ticket); "vacío" es pedir uno entero (insumo).
    // Si no dice cuál es el caso, se pregunta antes de recomendar. Una respuesta corta ("está vacío")
    // usa el equipo de la pregunta anterior.
    const ctx = consultaConContexto(problema, historialSeguro(historial));
    const hablaDeToner = mencionaInsumo(ctx) || pideTinta(ctx);
    const modelo = modeloEnTexto(ctx);
    if (!esAdmin && hablaDeToner && esRellenar(problema)) {
      return res.json(respuestaRapida("Rellenar el tóner o la tinta lo hace Soporte. Crea un ticket con el modelo de tu equipo y el color que necesitas.", "ticket"));
    }
    if (!esAdmin && pideTinta(problema) && !preguntaPorCual(problema) && !esRellenoVacio(problema)) {
      return res.json(respuestaRapida("Las tintas las gestiona Soporte. Crea un ticket con el modelo de tu impresora y el color que necesitas.", "ticket"));
    }
    if (hablaDeToner && !esRellenar(problema)) {
      if (esVacio(problema) || esAdmin) {
        if (!modelo) return res.json(respuestaRapida("Para decirte cuál te corresponde, dime el modelo exacto de tu impresora. Suele estar en una etiqueta en la parte trasera del equipo.", "ninguno"));
        const exacto = await insumoParaModelo(modelo, esAdmin);
        return res.json(respuestaRapida(exacto.texto, exacto.destino));
      }
      if (modelo || preguntaPorCual(problema)) {
        const cabeza = modelo
          ? `¿El tóner de tu ${modelo.toUpperCase()} ya está vacío o quieres rellenarlo?`
          : "¿El tóner ya está vacío o quieres rellenarlo? Dime también el modelo exacto de tu impresora (suele estar en una etiqueta en la parte trasera del equipo).";
        return res.json(respuestaRapida(`${cabeza}\n→ Está vacío: te digo qué insumo pedir.\n→ Quiero rellenarlo: lo hace Soporte (crea un ticket).`, "ninguno"));
      }
    }
    // "necesito 2 toner xerox magenta": si hay un insumo claro y hay existencias, la solicitud se crea.
    // Se crea también si la persona ya pidió antes uno de varios insumos (el preferido). Con cantidad mayor
    // a lo disponible, o sin preferido claro, se propone en una tarjeta.
    // Los administradores no crean solicitudes: su pedido sigue por la respuesta normal.
    if (!esAdmin && esPeticionDeSolicitud(problema)) {
      // "ocupo negro" después de "tengo una xerox c235": el equipo viene de la pregunta anterior.
      // En un seguimiento se muestra la tarjeta para confirmar; no se crea la solicitud sola.
      const consulta = consultaConContexto(problema, historialSeguro(historial));
      const seguimiento = consulta !== problema;
      const propuesta = await borradorSolicitud(consulta, req.usuario?.id_empleado);
      if (propuesta) {
        const { preferido, ...resto } = propuesta;
        const { prioridad, observaciones_generales, insumos } = resto.borrador;
        const item = insumos.length === 1 ? insumos[0] : insumos.find(i => i.id_insumo === preferido);
        if (item && !item.ajustada && !seguimiento) {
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
    // Administración: tickets pendientes con datos reales de la base (sin Gemini).
    if (esAdmin && esPreguntaTicketsPendientes(problema)) {
      const r = await resumenTicketsPendientes(req.usuario.id_empleado);
      if (r.total === 0) return res.json(respuestaRapida("Ahora mismo no hay tickets en proceso.", "ninguno"));
      const lista = r.urgentes.map(t => `→ ${t.folio_ticket} · ${t.titulo} · prioridad ${t.prioridad}`).join("\n");
      return res.json(respuestaRapida(
        `Hay ${r.total} ticket${r.total === 1 ? "" : "s"} en proceso: ${r.mios} asignado${r.mios === 1 ? "" : "s"} a ti y ${r.sinAsignar} sin técnico.\nLos más urgentes:\n${lista}`,
        "ticket"));
    }
    // Un tema suelto ("toner", "tengo un problema") no se adivina: el asistente pregunta qué necesita.
    if (esMensajeVago(problema)) {
      const opciones = esAdmin
        ? "→ Consultar existencias de insumos\n→ Un problema técnico para asignar a un técnico\n→ Una duda sobre el sistema"
        : "→ Reportar un problema (crea un ticket)\n→ Pedir un insumo (dime cuál y cuántos)\n→ Una duda o pasos para resolver algo";
      return res.json(respuestaRapida(`¿Qué necesitas? Para ayudarte mejor, elige una opción o cuéntamelo con tus palabras:\n${opciones}`, "ninguno"));
    }
    // Catálogo, inventario y registros entran como datos reales en pasosParaProblema; Gemini responde en conversación.
    const r = await pasosParaProblema(problema, req.usuario?.id_empleado, historial, { esAdmin });
    res.json(r);
  } catch (e) {
    const codigo = e.codigo || 500;
    if (codigo === 500) console.error("[asistente]", e.message);
    res.status(codigo).json({ error: codigo === 500 ? "No se pudieron generar los pasos. Intenta más tarde." : e.message });
  }
});

export default router;

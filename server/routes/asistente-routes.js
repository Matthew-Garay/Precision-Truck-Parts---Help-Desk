/**
 * asistente-routes.js — Asistente de pasos para resolver problemas.
 *
 *   POST /api/asistente/pasos   body: { problema, imagen?, historial? }   (autenticado)
 *     historial: [{ rol: "usuario" | "asistente", texto }], solo contexto de la conversación
 *   Respuesta: { pasos, generico, fuentes: [{ id, titulo, tipo }] }
 *   Si pide crear un ticket: { tipo: "ticket", borrador: { titulo, descripcion, prioridad, id_categoria }, categorias, aviso }
 *   Si pide un insumo: { tipo: "solicitud", id_empleado, borrador: { prioridad, observaciones_generales, insumos: [...] } }
 *   Si pide reabrir un ticket resuelto ("sigue fallando"): { tipo: "reabrir", borrador: { id_ticket, folio_ticket, titulo, motivo } }
 *   Las tres tarjetas no crean nada: la persona confirma con su acción (POST /api/tickets,
 *   POST /api/solicitudes o PATCH /api/tickets/:id/reabrir).
 *   Si soporte técnico pide la nota de cierre de un ticket: { tipo: "nota", borrador: { folio, titulo, nota } }
 *   (no guarda nada: la persona revisa la nota y la copia al ticket)
 *
 *   GET /api/asistente/perfil     (autenticado). Respuesta: { soporte: boolean }
 *   GET /api/asistente/contactos  (autenticado). Respuesta: { contactos: [{ nombre, correo }] }
 *
 * Cuota: POST /pasos tiene un máximo de consultas por hora y persona. Un límite de ráfaga por persona
 * cubre todo el módulo. Si Gemini bloquea el contenido, responde 422 con un mensaje controlado.
 *
 * @module server/routes/asistente-routes
 * @exports router (default)
 */
import { Router } from "express";
import rateLimit from "express-rate-limit";
import { requireAuth, esSoporteOAdmin } from '../middlewares/auth-middleware.js';
import { csrfProtection } from '../middlewares/security.js';
import { pasosParaProblema, borradorNotaCierre, borradorTicket, borradorSolicitud, ticketsAbiertosDe, ticketsResueltosDe, insumoParaModelo, describirInsumoDesdeFoto, insumosParecidos, resumenTicketsPendientes } from '../services/asistente.js';
import { contactosSoporte, textoContactos } from '../services/contactos-soporte.js';
import { esPeticionDeTicket, esPeticionDeSolicitud, esContinuacion, corregirOrtografia, preguntaDisponibilidad, esSintomaSinContexto, sinTildes, dentroDeLimite, pideTinta, esRellenoVacio, preguntaPorCual, modeloEnTexto, mencionaOdoo, mencionaInsumo, esMensajeVago, esPedidoDescripcion, esPreguntaTicketsPendientes, ticketAbiertoSimilar, esSeguimientoDeFalla, elegirTicketParaReabrir, esSaludo, respuestaSaludo, historialSeguro, consultaConContexto, esVacio, esRellenar, esPedidoNotaCierre, foliosEn } from '../utils/asistente-texto.js';

const router = Router();
router.use(csrfProtection);
router.use(requireAuth);

// Límite de ráfaga por persona (no por IP) para todas las rutas del asistente.
const asistenteLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => `empleado_${req.usuario?.id_empleado ?? 'anonimo'}`,
  message: { error: "Demasiadas consultas al asistente. Espera unos minutos e intenta de nuevo." },
});
router.use(asistenteLimiter);

const MAX_PROBLEMA = 500;
const MENSAJE_LIMITE = "Llegaste al límite de consultas por hora. Intenta más tarde.";

// Respuesta de texto del chat, sin tarjeta. Puede llevar un destino (botón de acción).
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

// Perfil del asistente: si la persona es de soporte técnico (o administración). Decide las sugerencias y herramientas.
router.get("/perfil", async (req, res) => {
  res.json({ soporte: await esSoporteOAdmin(req.usuario) });
});

// Contactos para los temas de Odoo. Vienen de la configuración del servidor, no del código.
router.get("/contactos", (req, res) => {
  res.json({ contactos: contactosSoporte() });
});

router.post("/pasos", async (req, res) => {
  const imagen = validarImagen(req.body?.imagen);
  if (req.body?.imagen && !imagen) return res.status(400).json({ error: "La foto debe ser JPEG, PNG o WEBP y pesar máximo 1 MB." });
  // Mayúsculas y errores de escritura se corrigen para leer la intención. Los folios no se tocan.
  const problema = corregirOrtografia(String(req.body?.problema ?? "").trim() || (imagen ? "Te envío una foto del problema." : ""));
  // Un saludo ("hola", "buenos días") es válido aunque sea corto. Con foto, el texto puede faltar.
  if (!imagen && problema.length < 5 && !esSaludo(problema)) return res.status(400).json({ error: "Describe el problema con al menos 5 caracteres." });
  if (problema.length > MAX_PROBLEMA) return res.status(400).json({ error: `El texto no puede pasar de ${MAX_PROBLEMA} caracteres.` });
  // Cuota por hora para todas las ramas (texto, foto, nota, tickets y solicitudes).
  if (!dentroDeLimite(req.usuario?.id_empleado)) return res.status(429).json({ error: MENSAJE_LIMITE });
  const historial = Array.isArray(req.body?.historial) ? req.body.historial.slice(-20) : [];
  try {
    const esAdmin = req.usuario?.id_rol === 1;
    const esSoporte = await esSoporteOAdmin(req.usuario);
    // Con foto, Gemini responde directo: las reglas de texto (saludo, tintas, modelos) no aplican.
    if (imagen) {
      // Administración: describir el insumo de la foto para el catálogo. Solo propone; guardar lo confirma el admin.
      if (esAdmin && esPedidoDescripcion(problema)) {
        const borrador = await describirInsumoDesdeFoto(imagen, problema);
        const candidatos = await insumosParecidos(borrador);
        return res.json({ tipo: "descripcion", borrador, candidatos });
      }
      const r = await pasosParaProblema(problema, req.usuario?.id_empleado, historial, { esAdmin, esSoporte, imagen });
      return res.json(r);
    }
    if (esSaludo(problema)) return res.json(respuestaCreada(respuestaSaludo(problema, esAdmin)));
    // Soporte: nota de cierre propuesta para un ticket (solo se muestra; nada se guarda).
    if (esSoporte && esPedidoNotaCierre(problema)) {
      const folio = [...foliosEn(problema)][0];
      if (!folio) return res.json(respuestaCreada("Dime el folio del ticket, por ejemplo: redacta la nota de cierre de ST-20261210-0001."));
      const nota = await borradorNotaCierre(folio, req.usuario.id_empleado);
      if (nota.error) return res.json(respuestaCreada(nota.error));
      return res.json({ tipo: "nota", borrador: nota });
    }
    // "sigue fallando": se propone reabrir el ticket resuelto que corresponde. La persona confirma en la tarjeta.
    // Si hay varios y no se distingue cuál, se pide el folio. Sin tickets resueltos, sigue el flujo normal.
    if (!esAdmin && esSeguimientoDeFalla(problema)) {
      const resueltos = await ticketsResueltosDe(req.usuario.id_empleado);
      if (resueltos.length > 0) {
        const elegido = elegirTicketParaReabrir(problema, resueltos);
        if (!elegido) {
          const lista = resueltos.slice(0, 5).map(t => `${t.folio_ticket} (${t.titulo})`).join(", ");
          return res.json(respuestaCreada(`Tienes varios tickets resueltos: ${lista}. Escribe "sigue fallando" con el folio del que volvió a fallar, por ejemplo: sigue fallando ${resueltos[0].folio_ticket}.`));
        }
        return res.json({
          tipo: "reabrir",
          borrador: { id_ticket: elegido.id_ticket, folio_ticket: elegido.folio_ticket, titulo: elegido.titulo, motivo: problema },
        });
      }
    }
    // "crea un ticket: ..." no pide pasos. La categoría sale de Gemini o del historial de tickets parecidos.
    // La tarjeta muestra la propuesta; el ticket se crea solo cuando la persona la confirma.
    if (esPeticionDeTicket(problema)) {
      if (esAdmin) return res.status(403).json({ error: "Los administradores no crean tickets: asígnalos desde Incidencias." });
      const { borrador, categorias } = await borradorTicket(problema);
      // Si ya tiene un ticket abierto por lo mismo, la tarjeta lo avisa y la persona decide.
      const repetido = borrador.id_categoria && borrador.titulo
        ? ticketAbiertoSimilar(problema, await ticketsAbiertosDe(req.usuario.id_empleado), borrador.id_categoria)
        : null;
      const aviso = repetido
        ? `Ya tienes el ticket ${repetido.folio_ticket} abierto por un problema parecido. Si es otro problema, confírmalo aquí.`
        : null;
      return res.json({ tipo: "ticket", borrador, categorias, aviso });
    }
    // Reglas de negocio, sin Gemini: Odoo va con sus contactos; las tintas las gestiona Soporte (ticket);
    // para rellenar o preguntar cuál corresponde, se busca el insumo exacto del modelo en el catálogo.
    if (mencionaOdoo(problema)) {
      // destino "odoo": el cliente arma el mensaje para Zoho Cliq (copiar y abrir), no se envía nada desde aquí.
      return res.json(respuestaRapida(`Lo de Odoo lo atienden ${textoContactos()}. Te preparé el mensaje: cópialo, ábrelo en Zoho Cliq y envíalo a cualquiera de los dos.`, "odoo"));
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
    // Con un modelo de equipo, la tinta se trata como el tóner: se responde con el insumo o se pregunta.
    if (!esAdmin && pideTinta(problema) && !modelo && !preguntaPorCual(problema) && !esRellenoVacio(problema)) {
      return res.json(respuestaRapida("Las tintas las gestiona Soporte. Crea un ticket con el modelo de tu impresora y el color que necesitas.", "ticket"));
    }
    if (hablaDeToner && !esRellenar(problema)) {
      if (esVacio(problema) || esAdmin || (modelo && preguntaDisponibilidad(problema))) {
        if (!modelo) return res.json(respuestaRapida("Para decirte cuál te corresponde, dime el modelo exacto de tu impresora. Suele estar en una etiqueta en la parte trasera del equipo.", "ninguno"));
        const exacto = await insumoParaModelo(modelo, esAdmin);
        return res.json(respuestaRapida(exacto.texto, exacto.destino));
      }
      if (modelo || preguntaPorCual(problema)) {
        const tinta = pideTinta(ctx) && !/\btoner\b/.test(sinTildes(ctx));
        const cabeza = modelo
          ? `¿${tinta ? "La tinta" : "El tóner"} de tu ${modelo.toUpperCase()} ya está ${tinta ? "vacía" : "vacío"} o quieres rellenarlo?`
          : `¿${tinta ? "La tinta" : "El tóner"} ya está ${tinta ? "vacía" : "vacío"} o quieres rellenarlo? Dime también el modelo exacto de tu impresora (suele estar en una etiqueta en la parte trasera del equipo).`;
        return res.json(respuestaRapida(`${cabeza}\n→ Está vacío: te digo qué insumo pedir.\n→ Quiero rellenarlo: lo hace Soporte (crea un ticket).`, "ninguno"));
      }
    }
    // "necesito 2 toner xerox magenta": si hay un insumo claro, la propuesta se muestra en una tarjeta
    // y la solicitud se crea solo cuando la persona la confirma. Los administradores no crean solicitudes.
    if (!esAdmin && esPeticionDeSolicitud(problema)) {
      // "ocupo negro" después de "tengo una xerox c235": el equipo viene de la pregunta anterior.
      const consulta = consultaConContexto(problema, historialSeguro(historial));
      const propuesta = await borradorSolicitud(consulta, req.usuario?.id_empleado);
      if (propuesta) {
        delete propuesta.preferido;
        return res.json({ tipo: "solicitud", id_empleado: req.usuario.id_empleado, ...propuesta });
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
    // Seguimiento sin tema nuevo ("sigue igual", "no funciona" después de una conversación): no se repiten pasos.
    // Si hay una conversación previa, se pide el reporte; si no, se pregunta de qué problema se trata.
    const hayTema = historialSeguro(historial).some(t => t.rol === 'usuario');
    if (esContinuacion(problema) || (hayTema && esSintomaSinContexto(problema))) {
      if (!hayTema) return res.json(respuestaRapida("¿Qué problema sigue? Cuéntame qué pasa con el equipo o el sistema.", "ninguno"));
      const siguiente = esAdmin
        ? "Si lo que probaste no funcionó, asígnalo a un técnico de Soporte desde Incidencias."
        : "Si ya probaste lo que te indiqué y sigue igual, repórtalo a Soporte para que un técnico lo revise. Queda registrado con lo que intentaste.";
      return res.json(respuestaRapida(siguiente, "ticket"));
    }
    // Un síntoma sin equipo ("no funciona", "error"): se pide lo mínimo para orientar, sin pasos genéricos.
    if (esSintomaSinContexto(problema)) {
      return res.json(respuestaRapida("Para ayudarte, dime qué equipo o sistema es, qué estabas haciendo y qué mensaje o síntoma ves en pantalla.", "ninguno"));
    }
    // Un tema suelto ("toner", "tengo un problema", "ayudame") no se adivina: el asistente pregunta qué necesita.
    if (esMensajeVago(problema)) {
      const opciones = esAdmin
        ? "→ Consultar existencias de insumos\n→ Un problema técnico para asignar a un técnico\n→ Una duda sobre el sistema"
        : "→ Reportar un problema (crea un ticket)\n→ Pedir un insumo (dime cuál y cuántos)\n→ Una duda o pasos para resolver algo";
      return res.json(respuestaRapida(`¿Qué necesitas? Para ayudarte mejor, elige una opción o cuéntamelo con tus palabras:\n${opciones}`, "ninguno"));
    }
    // Catálogo, inventario y registros entran como datos reales en pasosParaProblema; Gemini responde en conversación.
    const r = await pasosParaProblema(problema, req.usuario?.id_empleado, historial, { esAdmin, esSoporte });
    res.json(r);
  } catch (e) {
    const codigo = e.codigo || 500;
    if (codigo === 500) console.error("[asistente]", e.message);
    res.status(codigo).json({ error: codigo === 500 ? "No se pudieron generar los pasos. Intenta más tarde." : e.message });
  }
});

export default router;

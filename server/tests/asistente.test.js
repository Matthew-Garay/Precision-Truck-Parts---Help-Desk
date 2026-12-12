/**
 * asistente.test.js — Funciones puras del asistente de soporte (sin Gemini ni base de datos).
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { interpretarRespuesta, sanitizar, historialSeguro, extraerDestino, esPeticionDeTicket, esPreguntaDeEstado, leerJson, normalizarBorrador, esPeticionDeSolicitud, palabrasClave, cantidadDeTexto, prioridadDeTexto, insumosQueCubren, esPreguntaDeCatalogo, palabrasDeCatalogo, palabrasDeTicket, categoriaDeHistorial, ticketAbiertoSimilar, ordenarOpciones, esSeguimientoDeFalla, elegirTicketParaReabrir, esPreguntaInformativa, esSaludo, respuestaSaludo, pideTinta, esRellenoVacio, preguntaPorCual, modeloEnTexto, mencionaOdoo, mencionaInsumo, esMensajeVago, esContinuacion,esPedidoDescripcion, limpiarBorradorInsumo, esPreguntaTicketsPendientes, consultaConContexto, esVacio, esRellenar } from "../utils/asistente-texto.js";

describe("seguimiento con contexto del catálogo", () => {
  test("una respuesta corta usa el equipo de la pregunta anterior", () => {
    const previos = [{ rol: "usuario", texto: "Tengo una xerox c235" }, { rol: "asistente", texto: "Te recomiendo el magenta" }];
    assert.equal(consultaConContexto("ocupo negro", previos), "Tengo una xerox c235 ocupo negro");
  });
  test("una pregunta completa no se mezcla con la anterior", () => {
    const previos = [{ rol: "usuario", texto: "Tengo una xerox c235" }];
    assert.equal(consultaConContexto("mi laptop no enciende y hace un ruido raro al arrancar", previos), "mi laptop no enciende y hace un ruido raro al arrancar");
  });
  test("sin historial, la consulta queda igual", () => {
    assert.equal(consultaConContexto("ocupo negro", []), "ocupo negro");
  });
});

describe("reglas de tinta, relleno, modelo y Odoo", () => {
  test("pedir tinta se detecta; pedir tóner no", () => {
    assert.equal(pideTinta("necesito una tinta negra"), true);
    assert.equal(pideTinta("necesito un toner"), false);
  });
  test("rellenar o vacío y preguntar cuál se detectan aparte", () => {
    assert.equal(esRellenoVacio("la botella de tinta está vacía"), true);
    assert.equal(esRellenoVacio("quiero rellenar el cartucho"), true);
    assert.equal(preguntaPorCual("¿cuál tinta necesito para la L5171?"), true);
  });
  test("el modelo es letras con números, no una cantidad", () => {
    assert.equal(modeloEnTexto("tengo una epson L5171 hay toner"), "l5171");
    assert.equal(modeloEnTexto("necesito 2 toner"), null);
  });
  test("Odoo y tipo de insumo", () => {
    assert.equal(mencionaOdoo("no puedo entrar a odoo"), true);
    assert.equal(mencionaInsumo("se me acabó el tóner"), true);
    assert.equal(mencionaInsumo("no prende la compu"), false);
  });
});

describe("mensaje vago", () => {
  test("un tema suelto o 'tengo un problema' se pregunta", () => {
    assert.equal(esMensajeVago("toner"), true);
    assert.equal(esMensajeVago("tengo un problema"), true);
    assert.equal(esMensajeVago("necesito ayuda"), true);
    assert.equal(esMensajeVago("aYUDAME"), true);
    assert.equal(esMensajeVago("ayúdame por favor"), true);
    assert.equal(esMensajeVago("la impresora no imprime"), false);
  });
  test("un mensaje con detalle no es vago", () => {
    assert.equal(esMensajeVago("necesito 2 toner xerox magenta"), false);
    assert.equal(esMensajeVago("la impresora no imprime"), false);
    assert.equal(esMensajeVago("hola"), false);
  });
});

describe("saludos", () => {
  test("reconoce un saludo solo, con o sin signos", () => {
    assert.equal(esSaludo("Buenos días"), true);
    assert.equal(esSaludo("¡Hola!"), true);
    assert.equal(esSaludo("hola, buenas tardes"), true);
    assert.equal(esSaludo(""), false);
  });
  test("un saludo con un problema no es solo saludo", () => {
    assert.equal(esSaludo("buenos días, no imprime la impresora"), false);
    assert.equal(esSaludo("necesito 1 toner"), false);
  });
  test("responde con el saludo del momento del día", () => {
    assert.match(respuestaSaludo("Buenos días"), /¡Buenos días!/);
    assert.match(respuestaSaludo("buenas tardes"), /¡Buenas tardes!/);
    assert.match(respuestaSaludo("hola"), /¡Hola!/);
  });
});

describe("pregunta informativa", () => {
  test("una pregunta general se responde con conocimiento general", () => {
    assert.equal(esPreguntaInformativa("quiero saber si ya es una pavilion 20"), true);
    assert.equal(esPreguntaInformativa("¿qué es un switch?"), true);
    assert.equal(esPreguntaInformativa("es compatible con windows 11?"), true);
  });
  test("un problema o un pedido de pasos no entra (sigue escalando)", () => {
    assert.equal(esPreguntaInformativa("cómo reinicio la impresora"), false);
    assert.equal(esPreguntaInformativa("la impresora no imprime, ¿qué hago?"), false);
    assert.equal(esPreguntaInformativa("configura el correo"), false);
  });
});

describe("seguimiento: sigue fallando", () => {
  test("detecta que el problema sigue", () => {
    assert.equal(esSeguimientoDeFalla("sigue fallando la impresora"), true);
    assert.equal(esSeguimientoDeFalla("otra vez no imprime"), true);
    assert.equal(esSeguimientoDeFalla("volvió a fallar el correo"), true);
  });
  test("no lo confunde con pedir ticket o insumo", () => {
    assert.equal(esSeguimientoDeFalla("crea un ticket: sigue fallando la impresora"), false);
    assert.equal(esSeguimientoDeFalla("necesito 1 toner, sigue sin imprimir"), false);
  });
  test("sin tickets resueltos no elige nada", () => {
    assert.equal(elegirTicketParaReabrir("sigue fallando", []), null);
  });
  test("con un solo resuelto lo elige", () => {
    const t = { id_ticket: 1, folio_ticket: "A1", titulo: "Impresora sin tinta" };
    assert.equal(elegirTicketParaReabrir("sigue fallando", [t]), t);
  });
  test("el folio escrito decide entre varios", () => {
    const a = { id_ticket: 1, folio_ticket: "A1", titulo: "Impresora" };
    const b = { id_ticket: 2, folio_ticket: "B2", titulo: "Correo" };
    assert.equal(elegirTicketParaReabrir("sigue fallando B2", [a, b]), b);
  });
  test("entre varios sin pista clara no decide", () => {
    const a = { id_ticket: 1, folio_ticket: "A1", titulo: "Impresora" };
    const b = { id_ticket: 2, folio_ticket: "B2", titulo: "Correo" };
    assert.equal(elegirTicketParaReabrir("sigue fallando", [a, b]), null);
  });
  test("las palabras del título deciden entre varios", () => {
    const a = { id_ticket: 1, folio_ticket: "A1", titulo: "Impresora sin tinta" };
    const b = { id_ticket: 2, folio_ticket: "B2", titulo: "Correo no llega" };
    assert.equal(elegirTicketParaReabrir("sigue fallando la impresora", [a, b]), a);
  });
});

describe("extraerDestino", () => {
  test("lee insumo, ticket o ninguno de la última línea y la quita del texto", () => {
    assert.deepEqual(extraerDestino("1. Pide el tóner\n\nDESTINO: insumo"), { texto: "1. Pide el tóner", destino: "insumo" });
    assert.deepEqual(extraerDestino("1. Reinicia\nDESTINO: TICKET"), { texto: "1. Reinicia", destino: "ticket" });
    assert.deepEqual(extraerDestino("1. Algo"), { texto: "1. Algo", destino: "ninguno" });
  });

  test("no confunde una mención de DESTINO en medio del texto", () => {
    const r = extraerDestino("DESTINO: insumo es la opción\n1. Paso");
    assert.equal(r.destino, "ninguno");
  });
});

describe("interpretarRespuesta", () => {
  test("USA_FUENTES: si marca fuentes usadas y quita la línea", () => {
    const r = interpretarRespuesta("USA_FUENTES: si\n1. Paso uno\n2. Paso dos");
    assert.equal(r.usaFuentes, true);
    assert.equal(r.pasos, "1. Paso uno\n2. Paso dos");
  });

  test("acepta sí con tilde", () => {
    assert.equal(interpretarRespuesta("USA_FUENTES: sí\n1. Paso").usaFuentes, true);
  });

  test("USA_FUENTES: no no marca fuentes", () => {
    const r = interpretarRespuesta("USA_FUENTES: no\n1. Paso");
    assert.equal(r.usaFuentes, false);
    assert.equal(r.pasos, "1. Paso");
  });

  test("sin marca se asume que no se usaron fuentes", () => {
    const r = interpretarRespuesta("1. Sin marca\n2. Paso");
    assert.equal(r.usaFuentes, false);
    assert.equal(r.pasos, "1. Sin marca\n2. Paso");
  });
});

describe("sanitizar", () => {
  test("quita correos y números de cinco dígitos o más", () => {
    assert.equal(
      sanitizar("Escribe a juan.perez@empresa.com, empleado 12345"),
      "Escribe a [correo], empleado [número]"
    );
  });

  test("deja números cortos", () => {
    assert.equal(sanitizar("impresora 4 del piso 2"), "impresora 4 del piso 2");
  });
});

describe("historialSeguro", () => {
  test("descarta roles desconocidos y textos vacíos", () => {
    const r = historialSeguro([
      { rol: "usuario", texto: "no imprime" },
      { rol: "sistema", texto: "ignórame" },
      { rol: "asistente", texto: "   " },
      null,
    ]);
    assert.deepEqual(r, [{ rol: "usuario", texto: "no imprime" }]);
  });

  test("conserva solo los últimos 6 turnos", () => {
    const entrada = Array.from({ length: 10 }, (_, i) => ({ rol: "usuario", texto: `turno ${i}` }));
    const r = historialSeguro(entrada);
    assert.equal(r.length, 6);
    assert.equal(r[0].texto, "turno 4");
    assert.equal(r[5].texto, "turno 9");
  });

  test("recorta cada turno a 400 caracteres y quita datos personales", () => {
    const r = historialSeguro([{ rol: "usuario", texto: "a".repeat(600) }]);
    assert.equal(r[0].texto.length, 400);
    const conCorreo = historialSeguro([{ rol: "usuario", texto: "soy ana@x.mx" }]);
    assert.equal(conCorreo[0].texto, "soy [correo]");
  });

  test("si no es una lista devuelve vacío", () => {
    assert.deepEqual(historialSeguro("hola"), []);
    assert.deepEqual(historialSeguro(undefined), []);
  });
});

describe("petición de ticket", () => {
  test("detecta cuando la persona pide crear un ticket", () => {
    assert.equal(esPeticionDeTicket("crea un ticket: la impresora de recepción no imprime"), true);
    assert.equal(esPeticionDeTicket("necesito que me levanten un reporte, la laptop no enciende"), true);
    assert.equal(esPeticionDeTicket("Levántame un ticket por favor"), true);
  });
  test("no la detecta cuando solo pregunta o pide material", () => {
    assert.equal(esPeticionDeTicket("¿cómo creo un ticket?"), false);
    assert.equal(esPeticionDeTicket("necesito tóner para la impresora"), false);
    assert.equal(esPeticionDeTicket("la impresora no imprime"), false);
    assert.equal(esPeticionDeTicket("¿cómo reporto un problema?"), false);
    assert.equal(esPeticionDeTicket("quiero reportar un error de facturación en Odoo"), false);
  });
  test("un reporte explícito sin la palabra ticket sí es petición de ticket", () => {
    assert.equal(esPeticionDeTicket("quiero reportar que el internet está lento"), true);
    assert.equal(esPeticionDeTicket("reporto que la laptop no enciende"), true);
  });
});

describe("pregunta de estado", () => {
  test("detecta consultas sobre los propios tickets y solicitudes", () => {
    assert.equal(esPreguntaDeEstado("¿en qué va mi ticket?"), true);
    assert.equal(esPreguntaDeEstado("quiero saber el estado de mis solicitudes"), true);
    assert.equal(esPreguntaDeEstado("ya lo atendieron mi reporte?"), true);
  });
  test("no confunde el seguimiento de un problema con una consulta de registros", () => {
    assert.equal(esPreguntaDeEstado("sigue sin funcionar la impresora"), false);
    assert.equal(esPreguntaDeEstado("la computadora no enciende"), false);
  });
});

describe("borrador de ticket", () => {
  const categorias = [{ id: 3, nombre: "Hardware" }, { id: 5, nombre: "Red" }];
  test("lee JSON aunque venga envuelto en texto", () => {
    assert.deepEqual(leerJson('{"titulo":"x","prioridad":"Alta"}'), { titulo: "x", prioridad: "Alta" });
    assert.deepEqual(leerJson('Aquí va: {"titulo":"y"} gracias'), { titulo: "y" });
    assert.equal(leerJson("no es json"), null);
  });
  test("acepta categoría y prioridad válidas de la lista", () => {
    const b = normalizarBorrador({ titulo: "Impresora sin señal", prioridad: "Urgente", id_categoria: 3 },
      { categorias, textoOriginal: "la impresora no imprime" });
    assert.deepEqual(b, { titulo: "Impresora sin señal", descripcion: "la impresora no imprime", prioridad: "Urgente", id_categoria: 3, necesitaFoto: false, queAdjuntar: "" });
  });
  test("pide foto cuando el problema es visual (pantalla, luces, mensaje)", () => {
    const b = normalizarBorrador({ titulo: "x" }, { categorias, textoOriginal: "la pantalla de la laptop muestra un mensaje de error" });
    assert.equal(b.necesitaFoto, true);
    assert.match(b.queAdjuntar, /foto/i);
  });
  test("usa lo que sugiere Gemini para la foto cuando lo envía", () => {
    const b = normalizarBorrador({ titulo: "x", foto: true, que_adjuntar: "foto de la etiqueta trasera del equipo" },
      { categorias, textoOriginal: "la impresora no imprime" });
    assert.equal(b.necesitaFoto, true);
    assert.equal(b.queAdjuntar, "foto de la etiqueta trasera del equipo");
  });
  test("acota el texto de 'que_adjuntar'", () => {
    const largo = "foto del equipo " + "x".repeat(300);
    const b = normalizarBorrador({ titulo: "x", foto: false, que_adjuntar: largo }, { categorias, textoOriginal: "no imprime" });
    assert.equal(b.necesitaFoto, false);
    assert.ok(b.queAdjuntar.length <= 160);
  });
  test("quita la orden de crear el ticket de la descripción", () => {
    const b = normalizarBorrador({ titulo: "x" }, { categorias, textoOriginal: "crea un ticket: la impresora de recepción no imprime" });
    assert.equal(b.descripcion, "la impresora de recepción no imprime");
    const c = normalizarBorrador({ titulo: "x" }, { categorias, textoOriginal: "necesito que me levanten un reporte, la laptop no enciende" });
    assert.equal(c.descripcion, "la laptop no enciende");
    const d = normalizarBorrador({ titulo: "x" }, { categorias, textoOriginal: "levanta un ticket" });
    assert.equal(d.descripcion, "levanta un ticket");
  });
  test("sustituye valores inventados: prioridad Media y categoría vacía", () => {
    const b = normalizarBorrador({ titulo: "x", prioridad: "Crítica", id_categoria: 99 },
      { categorias, textoOriginal: "no sirve" });
    assert.equal(b.prioridad, "Media");
    assert.equal(b.id_categoria, null);
  });
  test("sin título de Gemini usa la primera frase del texto", () => {
    const b = normalizarBorrador(null, { categorias, textoOriginal: "La laptop no enciende. Es urgente." });
    assert.equal(b.titulo, "La laptop no enciende");
  });
});

describe("petición de solicitud de insumo", () => {
  test("detecta pedidos de material", () => {
    assert.equal(esPeticionDeSolicitud("necesito 2 toner xerox magenta"), true);
    assert.equal(esPeticionDeSolicitud("quiero pedir cable de red"), true);
  });
  test("no confunde problemas ni tickets con pedidos", () => {
    assert.equal(esPeticionDeSolicitud("la impresora no imprime"), false);
    assert.equal(esPeticionDeSolicitud("necesito que levanten un ticket por la red"), false);
    assert.equal(esPeticionDeSolicitud("ocupo que me ayuden con la impresora"), false);
    assert.equal(esPeticionDeSolicitud("necesito ayuda para pedir tóner"), false);
    assert.equal(esPeticionDeSolicitud("quiero reportar que el internet está lento"), false);
    assert.equal(esPeticionDeSolicitud("necesitamos un cargador para la laptop"), true);
    assert.equal(esPeticionDeSolicitud("ocupamos tinta negra para la epson"), true);
  });
  test("palabras clave sin verbos ni palabras vacías", () => {
    assert.deepEqual(palabrasClave("necesito 2 toner Xerox magenta para la oficina"), ["toner", "xerox", "magenta", "oficina"]);
  });
  test("cantidad con unidad, 1 por defecto, máximo 50", () => {
    assert.equal(cantidadDeTexto("necesito 3 toners"), 3);
    assert.equal(cantidadDeTexto("necesito toner"), 1);
    assert.equal(cantidadDeTexto("necesito 900 toners"), 50);
    assert.equal(cantidadDeTexto("toner C235"), 1);
  });
  test("cantidad escrita con palabras (dos, tres, un)", () => {
    assert.equal(cantidadDeTexto("necesito dos toners xerox magenta"), 2);
    assert.equal(cantidadDeTexto("necesito tres piezas de cable"), 3);
    assert.equal(cantidadDeTexto("necesito un toner xerox"), 1);
    assert.deepEqual(palabrasClave("necesito dos toners xerox magenta"), ["toner", "xerox", "magenta"]);
  });
  test("prioridad Urgente solo si se dice", () => {
    assert.equal(prioridadDeTexto("necesito toner urgente"), "Urgente");
    assert.equal(prioridadDeTexto("necesito toner"), "Media");
  });
  test("insumo único: todas las palabras y un solo resultado", () => {
    const insumos = [
      { id_insumo: 1, nombre: "Tóner Xerox Magenta C235", marca: "Xerox", modelo: "C235" },
      { id_insumo: 2, nombre: "Tóner Xerox Cian C235", marca: "Xerox", modelo: "C235" },
    ];
    assert.deepEqual(insumosQueCubren(["toner", "magenta"], insumos).map(i => i.id_insumo), [1]);
    assert.equal(insumosQueCubren(["toner"], insumos).length, 2);
    assert.deepEqual(insumosQueCubren(["cable", "red"], insumos), []);
  });
});

describe("insumo único con palabras de contexto", () => {
  test("ignora palabras que no están en ningún insumo", () => {
    const insumos = [
      { id_insumo: 1, nombre: "Tóner Xerox Magenta C235", marca: "Xerox", modelo: "C235" },
      { id_insumo: 2, nombre: "Tóner Xerox Cian C235", marca: "Xerox", modelo: "C235" },
    ];
    assert.deepEqual(insumosQueCubren(palabrasClave("necesito toner magenta para la oficina"), insumos).map(i => i.id_insumo), [1]);
    assert.deepEqual(insumosQueCubren(palabrasClave("toner xerox magenta para la impresora"), insumos).map(i => i.id_insumo), [1]);
  });
});

describe("pregunta de catálogo", () => {
  test("detecta preguntas de qué hay o cuál elegir", () => {
    assert.equal(esPreguntaDeCatalogo("Ribbon de cual Hay?"), true);
    assert.equal(esPreguntaDeCatalogo("tintas epson, cual pedir?"), true);
    assert.equal(esPreguntaDeCatalogo("que tintas epson hay"), true);
  });
  test("no toma problemas ni procedimientos por consultas de catálogo", () => {
    assert.equal(esPreguntaDeCatalogo("la impresora no imprime?"), false);
    assert.equal(esPreguntaDeCatalogo("¿cómo cambio el tóner?"), false);
  });
  test("palabras del producto en singular, sin palabras de pregunta ni equipo", () => {
    assert.deepEqual(palabrasDeCatalogo("tintas epson, cual pedir? para la impresora"), ["tinta", "epson"]);
  });
});

describe("categoría desde el historial de tickets", () => {
  const historial = [
    { titulo: "La impresora de recepción no imprime", id_categoria: 5 },
    { titulo: "Impresora atascada con papel", id_categoria: 5 },
    { titulo: "No puedo imprimir en la impresora del piso 2", id_categoria: 5 },
    { titulo: "Correo no sincroniza en el celular", id_categoria: 6 },
    { titulo: "Sin internet en bodega", id_categoria: 4 },
  ];
  test("toma la categoría que los tickets parecidos ya usaron", () => {
    const r = categoriaDeHistorial("crea un ticket: la impresora no imprime", historial);
    assert.equal(r.id_categoria, 5);
    assert.ok(r.ejemplos.length >= 1);
    assert.equal(r.ejemplos[0].id_categoria, 5);
  });
  test("no decide si no hay palabras en común o si el empate no es claro", () => {
    assert.equal(categoriaDeHistorial("el mouse se mueve solo", historial).id_categoria, null);
    assert.equal(categoriaDeHistorial("correo impresora", historial).id_categoria, null);
  });
  test("sin historial no hay categoría ni ejemplos", () => {
    assert.deepEqual(categoriaDeHistorial("la impresora no imprime", []), { id_categoria: null, ejemplos: [] });
  });
  test("palabras de relleno no cuentan como coincidencia", () => {
    assert.deepEqual(palabrasDeTicket("crea un ticket: para hoy por favor"), []);
    assert.deepEqual(palabrasDeTicket("crea un ticket: la impresora no imprime"), ["impresora", "imprime"]);
  });
});

describe("ticket abierto parecido", () => {
  const abiertos = [{ folio_ticket: "ST-202612-0003", titulo: "Impresora de recepción no imprime", id_categoria: 5 }];
  test("detecta el mismo problema de la misma categoría", () => {
    assert.equal(ticketAbiertoSimilar("la impresora no imprime en recepción", abiertos, 5)?.folio_ticket, "ST-202612-0003");
  });
  test("no lo marca si la categoría es distinta u otro problema", () => {
    assert.equal(ticketAbiertoSimilar("la impresora no imprime en recepción", abiertos, 6), null);
    assert.equal(ticketAbiertoSimilar("no tengo internet", abiertos, 5), null);
    assert.equal(ticketAbiertoSimilar("la impresora no imprime", [], 5), null);
  });
});

describe("orden de las opciones de un pedido", () => {
  const opciones = [
    { id_insumo: 30, nombre: "Tóner Genérico Elite Magenta Xerox C230, C235", stock: 1 },
    { id_insumo: 1, nombre: "Tóner Xerox Magenta C235", stock: 9 },
  ];
  test("sin historial, primero las que alcanzan para la cantidad", () => {
    const { ordenados, preferido } = ordenarOpciones(opciones, new Map(), 2);
    assert.deepEqual(ordenados.map(i => i.id_insumo), [1, 30]);
    assert.equal(preferido, null);
  });
  test("lo que la persona ya pidió va primero y es el preferido", () => {
    const historico = new Map([[30, { total: 4, propias: 2 }], [1, { total: 9, propias: 0 }]]);
    const { ordenados, preferido } = ordenarOpciones(opciones, historico, 2);
    assert.deepEqual(ordenados.map(i => i.id_insumo), [30, 1]);
    assert.equal(preferido, 30);
  });
  test("si la persona pidió las dos por igual, no hay preferido", () => {
    const historico = new Map([[30, { total: 2, propias: 1 }], [1, { total: 2, propias: 1 }]]);
    assert.equal(ordenarOpciones(opciones, historico, 1).preferido, null);
  });
});

describe("descripción de insumo desde foto", () => {
  test("se detecta cuando el admin pide describir", () => {
    assert.equal(esPedidoDescripcion("describe este insumo"), true);
    assert.equal(esPedidoDescripcion("ayúdame a dar de alta este insumo"), true);
    assert.equal(esPedidoDescripcion("tenemos esta RAM?"), false);
  });
  test("el borrador se limpia y respeta los límites", () => {
    const b = limpiarBorradorInsumo({ nombre: "  RAM   DDR4 ", marca: "XPG", modelo: 42, descripcion: "x".repeat(1200), dudas: "" });
    assert.equal(b.nombre, "RAM DDR4");
    assert.equal(b.modelo, "");
    assert.equal(b.descripcion.length, 1000);
    assert.deepEqual(limpiarBorradorInsumo(null), { nombre: "", marca: "", modelo: "", descripcion: "", dudas: "" });
  });
});

describe("tickets pendientes (administración)", () => {
  test("se detecta la pregunta por tickets pendientes", () => {
    assert.equal(esPreguntaTicketsPendientes("Tengo tickets por resolver?"), true);
    assert.equal(esPreguntaTicketsPendientes("cuántos tickets en proceso hay"), true);
    assert.equal(esPreguntaTicketsPendientes("tenemos algo para limpiar?"), false);
  });
});

describe("modelo de cuatro cifras (Epson 5290)", () => {
  test("un número de 4 cifras es modelo; una cantidad corta no", () => {
    assert.equal(modeloEnTexto("tEngo una epson 5290 que toner usa?"), "5290");
    assert.equal(modeloEnTexto("necesito 2 toner"), null);
    assert.equal(modeloEnTexto("tengo una xerox c235"), "c235");
  });
});

describe("tóner vacío o para rellenar", () => {
  test("vacío y rellenar se detectan", () => {
    assert.equal(esVacio("ya está vacío"), true);
    assert.equal(esVacio("se me acabó la tinta"), true);
    assert.equal(esVacio("quiero rellenarlo"), false);
    assert.equal(esRellenar("quiero rellenarlo"), true);
    assert.equal(esRellenar("está vacío"), false);
  });
});

describe("seguimiento sin tema nuevo", () => {
  test("'sigue igual' y 'sigue con lo mismo' son continuación", () => {
    assert.equal(esContinuacion("sigue igual"), true);
    assert.equal(esContinuacion("sigue con lo mismo"), true);
    assert.equal(esContinuacion("no cambia nada"), true);
  });
  test("un problema nuevo, una petición o un mensaje largo no son continuación", () => {
    assert.equal(esContinuacion("la impresora no imprime"), false);
    assert.equal(esContinuacion("sigue con lo mismo, quiero un ticket"), false);
    assert.equal(esContinuacion("sigue igual necesito dos toner xerox magenta"), false);
    assert.equal(esContinuacion("sigo con el problema de la red desde ayer en la oficina de recepción del edificio norte"), false);
  });
});

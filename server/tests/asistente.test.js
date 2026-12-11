/**
 * asistente.test.js — Funciones puras del asistente de soporte (sin Gemini ni base de datos).
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { interpretarRespuesta, sanitizar, historialSeguro, extraerDestino, esPeticionDeTicket, esPreguntaDeEstado, leerJson, normalizarBorrador, esPeticionDeSolicitud, palabrasClave, cantidadDeTexto, prioridadDeTexto, insumosQueCubren, esPreguntaDeCatalogo, palabrasDeCatalogo, palabrasDeTicket, categoriaDeHistorial, ticketAbiertoSimilar, ordenarOpciones } from "../utils/asistente-texto.js";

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
    assert.deepEqual(b, { titulo: "Impresora sin señal", descripcion: "la impresora no imprime", prioridad: "Urgente", id_categoria: 3 });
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

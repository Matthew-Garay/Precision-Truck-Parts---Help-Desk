/**
 * asistente-consultas.test.js — Datos reales del asistente: herramientas de consulta con sus
 * permisos, y el ciclo de llamada a Gemini con herramientas. La base es la de pruebas; la
 * respuesta de Gemini se simula (no se llama a la red).
 *
 * Cubre: tickets y solicitudes solo del propio empleado (administración ve todos), insumos sin
 * cifras para el empleado, manuales publicados únicamente, validación de parámetros y de
 * términos (inyección), salida sin correos ni campos internos, y la integración con
 * pasosParaProblema (la respuesta se basa en el resultado de la herramienta).
 */
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { prepararBD, cerrarBD } from "./_bd-prueba.js";
import { foliosEn, quitarFoliosNoVerificados } from "../utils/asistente-texto.js";

let consultas, asistente, Conocimiento;

const ADMIN = { idEmpleado: 1, esAdmin: true };
const EMPLEADO = { idEmpleado: 3, esAdmin: false };

const llamada = (name, args) => ({ candidates: [{ content: { role: "model", parts: [{ functionCall: { name, args } }] } }] });
const texto = (t) => ({ candidates: [{ content: { role: "model", parts: [{ text: t }] } }] });
const tieneRespuestaDeHerramienta = (cuerpo) => cuerpo.contents.some(c => c.parts?.some(p => p.functionResponse));

/** Sustituye fetch: registra cada petición a Gemini y responde con lo que devuelva `respuesta`. */
const enviadas = [];
const originalFetch = globalThis.fetch;
function simularGemini(respuesta) {
  enviadas.length = 0;
  globalThis.fetch = async (_url, opts) => {
    const cuerpo = JSON.parse(opts.body);
    enviadas.push(cuerpo);
    return new Response(JSON.stringify(respuesta(cuerpo)), { status: 200, headers: { "content-type": "application/json" } });
  };
}

describe("datos reales del asistente", () => {
  before(async () => {
    await prepararBD();
    // Una tercera persona, para comprobar que no ve lo de la otra.
    await pool_(`INSERT INTO empleado (id_empleado, nombre, ap_paterno, email, password, rol, id_puesto, id_sucursal)
      VALUES (4, 'Otra', 'Persona', 'otra4@prueba.test', 'x', 'Usuario', 2, 2)`);
    await pool_(`INSERT INTO ticket (id_ticket, folio_ticket, titulo, descripcion, prioridad, estatus, id_empleado, id_categoria, id_tecnico, fecha_resuelto)
      VALUES (1, 'ST-20261210-0001', 'Impresora no imprime, escribir a ana@ejemplo.com', 'Detalle interno', 'Alta', 'En proceso', 3, 1, NULL, NULL),
             (2, 'ST-20261210-0002', 'Correo caído en otra cuenta', 'Detalle ajeno', 'Media', 'Resuelto', 4, 1, 1, NOW())`);
    // Una solicitud ya decidida lleva fecha de atención; una en proceso no (regla de la tabla).
    await pool_(`INSERT INTO solicitud (id_solicitud, folio_solicitud, estatus, prioridad, id_empleado, fecha_atencion)
      VALUES (1, 'SAL-20261210-0001', 'Aceptado', 'Media', 3, NOW())`);
    await pool_(`INSERT INTO solicitud (id_solicitud, folio_solicitud, estatus, prioridad, id_empleado)
      VALUES (2, 'SAL-20261210-0002', 'En proceso', 'Alta', 4)`);
    await pool_(`INSERT INTO solicitud_insumo (id_solicitud, id_insumo, cantidad, cantidad_aprobada)
      VALUES (1, 1, 2, 1), (1, 2, 1, 0), (2, 1, 1, NULL)`);
    // Insumo oculto al público (el empleado no debe verlo) y uno agotado.
    await pool_(`INSERT INTO insumo (id_insumo, nombre, id_categoria, stock) VALUES (4, 'Tóner agotado prueba', 1, 0)`);
    await pool_(`UPDATE insumo SET visible_publico = 0 WHERE id_insumo = 3`);
    // Un manual publicado y un artículo sin publicar.
    await pool_(`INSERT INTO documento (id_documento, tipo, titulo, contenido, ruta_pdf, id_categoria, publicado)
      VALUES (1, 'manual', 'Manual impresora prueba', 'Para reiniciar la impresora mantenga presionado el botón de encendido cinco segundos.', 'manual-prueba.pdf', 1, 1),
             (2, 'articulo', 'Borrador impresora', 'Texto del borrador impresora sin publicar.', NULL, 1, 0)`);
    consultas = await import("../services/asistente-consultas.js");
    asistente = await import("../services/asistente.js");
    Conocimiento = (await import("../services/conocimiento.js")).default;
    Conocimiento.invalidarIndice();
    process.env.GEMINI_API_KEY = "clave-de-prueba";
  });

  after(async () => {
    globalThis.fetch = originalFetch;
    await cerrarBD();
  });

  describe("tickets", () => {
    test("un empleado solo ve sus propios tickets", async () => {
      const r = await consultas.ejecutarHerramienta("consultar_tickets", {}, EMPLEADO);
      assert.deepEqual(r.tickets.map(t => t.folio), ["ST-20261210-0001"]);
    });

    test("administración ve los tickets de todos", async () => {
      const r = await consultas.ejecutarHerramienta("consultar_tickets", {}, ADMIN);
      assert.deepEqual(r.tickets.map(t => t.folio).sort(), ["ST-20261210-0001", "ST-20261210-0002"]);
    });

    test("el folio de otra persona no se revela a un empleado", async () => {
      const r = await consultas.ejecutarHerramienta("consultar_tickets", { folio: "ST-20261210-0002" }, EMPLEADO);
      assert.deepEqual(r.tickets, []);
    });

    test("un folio transcrito con guion doble o sin fecha encuentra el ticket propio", async () => {
      const r = await consultas.ejecutarHerramienta("consultar_tickets", { folio: "st--0001" }, EMPLEADO);
      assert.deepEqual(r.tickets.map(t => t.folio), ["ST-20261210-0001"]);
    });

    test("la forma parcial no revela un ticket ajeno", async () => {
      const r = await consultas.ejecutarHerramienta("consultar_tickets", { folio: "0002" }, EMPLEADO);
      assert.deepEqual(r.tickets, []);
    });

    test("filtra por estatus", async () => {
      const r = await consultas.ejecutarHerramienta("consultar_tickets", { estatus: "Resuelto" }, ADMIN);
      assert.deepEqual(r.tickets.map(t => t.folio), ["ST-20261210-0002"]);
    });

    test("un estatus o folio con formato no válido se rechaza", async () => {
      const estatus = await consultas.ejecutarHerramienta("consultar_tickets", { estatus: "En proceso' OR '1'='1" }, ADMIN);
      const folio = await consultas.ejecutarHerramienta("consultar_tickets", { folio: "x' OR 1=1 --" }, ADMIN);
      assert.ok(estatus.error);
      assert.ok(folio.error);
    });

    test("la salida no trae correos, descripciones ni identificadores internos", async () => {
      const r = await consultas.ejecutarHerramienta("consultar_tickets", {}, ADMIN);
      const json = JSON.stringify(r);
      assert.ok(!json.includes("@"), "no debe haber correos");
      assert.ok(!json.includes("Detalle"), "no debe haber descripciones");
      assert.ok(!json.includes("id_empleado"), "no debe haber identificadores");
      assert.ok(json.includes("[correo]"), "el correo del título se oculta");
    });
  });

  describe("solicitudes de insumos", () => {
    test("una respuesta no puede citar un folio que no vio el modelo", async () => {
      simularGemini(cuerpo => tieneRespuestaDeHerramienta(cuerpo)
        ? texto("No hay tickets con el folio ST-20231024-0002.\nDESTINO: ninguno")
        : llamada("consultar_tickets", { folio: "0002" }));
      const r = await asistente.pasosParaProblema("necesito saber del ticket 0002", 3, []);
      assert.doesNotMatch(r.pasos, /ST-20231024-0002/);
      assert.match(r.pasos, /\[folio no verificado\]/);
    });

    test("un empleado solo ve sus solicitudes, con partidas y su estado", async () => {
      const r = await consultas.ejecutarHerramienta("consultar_solicitudes", {}, EMPLEADO);
      assert.deepEqual(r.solicitudes.map(s => s.folio), ["SAL-20261210-0001"]);
      const partidas = r.solicitudes[0].partidas;
      assert.deepEqual(partidas.map(p => p.estado), ["aprobada", "no aprobada"]);
      assert.equal(partidas[0].pedida, 2);
      assert.equal(partidas[0].aprobada, 1);
    });

    test("administración ve todas, y una partida sin decidir figura como pendiente", async () => {
      const r = await consultas.ejecutarHerramienta("consultar_solicitudes", {}, ADMIN);
      assert.equal(r.solicitudes.length, 2);
      const otra = r.solicitudes.find(s => s.folio === "SAL-20261210-0002");
      assert.equal(otra.partidas[0].estado, "pendiente");
    });

    test("no devuelve observaciones ni datos del solicitante", async () => {
      const json = JSON.stringify(await consultas.ejecutarHerramienta("consultar_solicitudes", {}, ADMIN));
      assert.ok(!json.includes("observacion"));
      assert.ok(!json.includes("id_empleado"));
      assert.ok(!json.includes("@"));
    });
  });

  describe("disponibilidad de insumos", () => {
    test("el empleado ve si está disponible, sin cifras, y no ve los insumos ocultos", async () => {
      const r = await consultas.ejecutarHerramienta("consultar_disponibilidad_insumos", { termino: "prueba" }, EMPLEADO);
      const nombres = r.insumos.map(i => i.nombre);
      assert.ok(nombres.includes("Tóner prueba"));
      assert.ok(!nombres.includes("Ribbon prueba"), "un insumo oculto al público no se muestra");
      const agotado = r.insumos.find(i => i.nombre === "Tóner agotado prueba");
      assert.equal(agotado.disponible, false);
      assert.equal(r.insumos.find(i => i.nombre === "Tóner prueba").disponible, true);
      const json = JSON.stringify(r);
      assert.ok(!/existencias|"stock"|"estado"/.test(json), "el empleado no recibe cifras de existencias");
    });

    test("administración ve existencias y estado de stock", async () => {
      const r = await consultas.ejecutarHerramienta("consultar_disponibilidad_insumos", { termino: "prueba" }, ADMIN);
      const ribbon = r.insumos.find(i => i.nombre === "Ribbon prueba");
      assert.equal(ribbon.existencias, 1);
      assert.equal(ribbon.estado, "Stock bajo");
      assert.equal(r.insumos.find(i => i.nombre === "Tóner agotado prueba").estado, "Sin stock");
    });

    test("el término se trata como texto: comodines y sintaxis SQL se rechazan", async () => {
      const comodin = await consultas.ejecutarHerramienta("consultar_disponibilidad_insumos", { termino: "%" }, ADMIN);
      const sql = await consultas.ejecutarHerramienta("consultar_disponibilidad_insumos", { termino: "' OR 1=1 --" }, ADMIN);
      const corto = await consultas.ejecutarHerramienta("consultar_disponibilidad_insumos", { termino: "a" }, ADMIN);
      assert.ok(comodin.error);
      assert.ok(sql.error);
      assert.ok(corto.error);
    });

    test("solo se aceptan en la respuesta los folios que aparecen en los datos", () => {
      const permitidos = foliosEn("mi ticket st-20261210-0001 y los datos");
      assert.deepEqual([...permitidos], ["ST-20261210-0001"]);
      assert.equal(
        quitarFoliosNoVerificados("Tu ticket ST-20261210-0001 y el ST-20231024-0002.", permitidos),
        "Tu ticket ST-20261210-0001 y el [folio no verificado]."
      );
    });

    test("escapar LIKE deja el término literal", () => {
      assert.equal(consultas.escaparLike("100%_x\\"), "100\\%\\_x\\\\");
      assert.equal(consultas.validarTermino("  tóner   xerox "), "tóner xerox");
      assert.equal(consultas.validarTermino("x"), null);
    });
  });

  describe("manuales y artículos", () => {
    test("devuelve el manual publicado con su página, sin rutas de archivo", async () => {
      const r = await consultas.ejecutarHerramienta("buscar_manuales", { termino: "reiniciar" }, EMPLEADO);
      assert.equal(r.resultados.length, 1);
      const m = r.resultados[0];
      assert.equal(m.tipo, "manual");
      assert.equal(m.id, 1);
      assert.deepEqual(Object.keys(m).sort(), ["fragmento", "id", "pagina", "tipo", "titulo"]);
    });

    test("un artículo sin publicar no aparece para nadie", async () => {
      const empleado = await consultas.ejecutarHerramienta("buscar_manuales", { termino: "borrador" }, EMPLEADO);
      const admin = await consultas.ejecutarHerramienta("buscar_manuales", { termino: "borrador" }, ADMIN);
      assert.deepEqual(empleado.resultados, []);
      assert.deepEqual(admin.resultados, []);
    });
  });

  describe("control de la llamada", () => {
    test("sin sesión válida no se consulta nada", async () => {
      const r = await consultas.ejecutarHerramienta("consultar_tickets", {}, { idEmpleado: undefined });
      assert.ok(r.error);
    });

    test("una herramienta que no existe no se ejecuta, aunque su nombre sea de un objeto del sistema", async () => {
      assert.ok((await consultas.ejecutarHerramienta("constructor", {}, ADMIN)).error);
      assert.ok((await consultas.ejecutarHerramienta("eliminar_tickets", {}, ADMIN)).error);
    });

    test("los argumentos que no son un objeto se tratan como vacíos", async () => {
      const r = await consultas.ejecutarHerramienta("consultar_tickets", "x", ADMIN);
      assert.ok(Array.isArray(r.tickets));
    });
  });

  describe("llamada a Gemini con herramientas", () => {
    test("ejecuta la herramienta pedida y devuelve su resultado al modelo", async () => {
      simularGemini(cuerpo => tieneRespuestaDeHerramienta(cuerpo)
        ? texto("Tu ticket ST-20261210-0001 sigue en proceso.")
        : llamada("consultar_tickets", {}));
      const ejecutadas = [];
      const r = await asistente.llamarGeminiConHerramientas("¿Cómo va mi ticket?", {
        herramientas: consultas.HERRAMIENTAS,
        ejecutar: async (nombre) => {
          ejecutadas.push(nombre);
          return { tickets: [{ folio: "ST-20261210-0001" }] };
        },
      });
      assert.equal(r.texto, "Tu ticket ST-20261210-0001 sigue en proceso.");
      assert.deepEqual(ejecutadas, ["consultar_tickets"]);
      assert.equal(enviadas.length, 2);
      assert.equal(enviadas[0].tools[0].functionDeclarations.length, consultas.HERRAMIENTAS.length);
      const devuelto = enviadas[1].contents.at(-1).parts[0].functionResponse;
      assert.equal(devuelto.name, "consultar_tickets");
      assert.deepEqual(devuelto.response, { tickets: [{ folio: "ST-20261210-0001" }] });
    });

    test("sin herramientas declaradas, la petición no lleva tools", async () => {
      simularGemini(() => texto("Respuesta directa."));
      const r = await asistente.llamarGeminiConHerramientas("Hola", {});
      assert.equal(r.texto, "Respuesta directa.");
      assert.equal(enviadas[0].tools, undefined);
    });

    test("si el modelo insiste en consultar, la última petición va sin herramientas", async () => {
      simularGemini(cuerpo => cuerpo.tools ? llamada("consultar_tickets", {}) : texto("Con lo que tengo, no hay más datos."));
      const r = await asistente.llamarGeminiConHerramientas("Dame todo", {
        herramientas: consultas.HERRAMIENTAS, maxRondas: 2, ejecutar: async () => ({ tickets: [] }),
      });
      assert.equal(r.texto, "Con lo que tengo, no hay más datos.");
      assert.equal(enviadas.length, 3);
      assert.equal(enviadas.at(-1).tools, undefined);
    });
  });

  describe("pasos del asistente con datos reales", () => {
    test("la respuesta del empleado se basa en su ticket y lo marca como dato consultado", async () => {
      simularGemini(cuerpo => tieneRespuestaDeHerramienta(cuerpo)
        ? texto("USA_FUENTES: no\nTu ticket ST-20261210-0001 sigue En proceso.\nDESTINO: ninguno")
        : llamada("consultar_tickets", { folio: "ST-20261210-0001" }));
      const r = await asistente.pasosParaProblema("necesito saber el estado de mi ticket ST-20261210-0001", 3, []);
      assert.match(r.pasos, /ST-20261210-0001 sigue En proceso/);
      assert.equal(r.usaRegistros, true);
      assert.equal(r.generico, false);
      assert.doesNotMatch(r.pasos, /procedimientos aprobados/);
    });

    test("si el folio es de otra persona, el modelo recibe una lista vacía y no el ticket", async () => {
      simularGemini(cuerpo => tieneRespuestaDeHerramienta(cuerpo)
        ? texto("No encuentro un ticket con ese folio entre los tuyos. Revisa Historial de Incidencias.\nDESTINO: ninguno")
        : llamada("consultar_tickets", { folio: "ST-20261210-0002" }));
      const r = await asistente.pasosParaProblema("necesito saber el estado del ticket ST-20261210-0002", 3, []);
      const devuelto = enviadas[1].contents.at(-1).parts[0].functionResponse.response;
      assert.deepEqual(devuelto, { tickets: [] });
      assert.doesNotMatch(JSON.stringify(enviadas[1]), /Correo caído en otra cuenta|Detalle ajeno/);
      assert.match(r.pasos, /No encuentro/);
    });
  });
});

/** Ejecuta una sentencia SQL en la base de pruebas (la conexión se abre al usarla). */
async function pool_(sql) {
  const { default: p } = await import("../config/db.js");
  await p.query(sql);
}

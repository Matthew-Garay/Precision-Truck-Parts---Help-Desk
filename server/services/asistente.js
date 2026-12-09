/**
 * asistente.js — Pasos para resolver un problema, con Gemini.
 *
 * Flujo: busca en la base de conocimiento los artículos y manuales que
 * correspondan al problema, y pide a Gemini una lista corta de pasos usando
 * solo esos textos. Si no hay material, Gemini da pasos generales y se marca así.
 *
 * Privacidad: antes de enviar, se quitan correos y números largos (p. ej.
 * número de empleado o de serie). La clave va solo en server/.env (GEMINI_API_KEY).
 * Las funciones puras (limpieza, historial, límite, lectura de la respuesta)
 * están en server/utils/asistente-texto.js.
 *
 * @module server/services/asistente
 * @exports pasosParaProblema, configurado, fuentesPara, llamarGemini
 */
import Conocimiento from './conocimiento.js';
import pool from '../config/db.js';
import { buscar } from '../utils/busqueda-conocimiento.js';
import { sanitizar, historialSeguro, dentroDeLimite, interpretarRespuesta } from '../utils/asistente-texto.js';
import { STOCK_BAJO } from '../utils/stock.js';

const MODELO = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
const TIMEOUT_MS = 20000;
const MAX_FUENTES = 3;
const MAX_CARACTERES_FUENTE = 1500;

export const configurado = () => Boolean(process.env.GEMINI_API_KEY);

/** Artículos y manuales publicados que mejor responden al problema. */
export const fuentesPara = async (problema) => {
  const docs = (await Conocimiento.indice()).filter(d => d.publicado !== false);
  // buscar() quita el cuerpo del resultado: se toma del índice por id y tipo.
  return buscar(docs, problema, { limite: MAX_FUENTES }).map(r => ({
    ...r,
    cuerpo: docs.find(d => d.id === r.id && d.tipo === r.tipo)?.cuerpo ?? r.fragmento ?? '',
  }));
};

const instruccion = `Eres el asistente de soporte técnico de Precision HelpDesk.
Responde en español. La PRIMERA línea debe ser exactamente "USA_FUENTES: si" si los pasos salen de las FUENTES, o "USA_FUENTES: no" si no hay fuentes útiles y das pasos generales.
Después, una lista numerada de 3 a 6 pasos breves y concretos. No inventes datos.
Si el ROL es administrador y preguntan qué comprar o por existencias, responde con los nombres exactos de los insumos del INVENTARIO (con sus existencias), agrupados por categoría. En ese caso no des pasos genéricos y puedes usar más de 6 líneas. No inventes precios, proveedores ni cantidades que no aparezcan en el INVENTARIO.
Si el ROL es empleado y preguntan por existencias, di en una frase que no puedes mostrar existencias y que pueden pedir el insumo en Gestión de Insumos > Nueva Solicitud.
Si hay CONVERSACIÓN PREVIA, úsala para entender mensajes de seguimiento (por ejemplo "sigue sin funcionar"), pero responde solo al último mensaje del usuario.
No pidas ni repitas datos personales. No respondas nada que no sea de soporte.`;

/**
 * Resumen de inventario para administración: insumos activos sin stock o con stock bajo,
 * con el mismo límite que las alertas. Solo lectura. Devuelve '' si no hay nada que mostrar.
 */
export const inventarioParaAdmin = async () => {
  const [[resumen]] = await pool.query(
    `SELECT COUNT(*) AS total,
            SUM(stock = 0) AS sin_stock,
            SUM(stock > 0 AND stock <= ?) AS bajo
       FROM insumo WHERE activo = 1`,
    [STOCK_BAJO]
  );
  const [filas] = await pool.query(
    `SELECT i.nombre, i.marca, i.modelo, i.stock, c.nombre_categoria AS categoria
       FROM insumo i JOIN categoria c ON c.id_categoria = i.id_categoria
      WHERE i.activo = 1 AND i.stock <= ?
      ORDER BY i.stock, c.nombre_categoria, i.nombre
      LIMIT 80`,
    [STOCK_BAJO]
  );
  if (!resumen?.total) return '';
  const lineas = filas.map(f =>
    `- ${f.nombre}${f.marca ? ` (${f.marca}${f.modelo ? ' ' + f.modelo : ''})` : ''} · ${f.categoria} · existencias: ${f.stock}`);
  return `INVENTARIO (activos: ${resumen.total}; sin stock: ${resumen.sin_stock}; stock bajo: ${resumen.bajo}):\n` +
    (lineas.length ? lineas.join('\n') : 'Sin insumos sin stock ni con stock bajo.');
};

/** Llama a Gemini y devuelve el texto de la respuesta. */
const ESPERA_REINTENTO_MS = 2000;

export const llamarGemini = async (contenido) => {
  // Gemini a veces responde 429/503 por saturación: se reintenta una vez antes de rendirse.
  for (let intento = 1; intento <= 2; intento++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODELO}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: instruccion }] },
          contents: [{ role: 'user', parts: [{ text: contenido }] }],
          generationConfig: { temperature: 0.2, maxOutputTokens: 1200 },
        }),
        signal: ctrl.signal,
      });
      const datos = await res.json().catch(() => ({}));
      if (res.status === 429 || res.status === 503) {
        if (intento === 1) { await new Promise(r => setTimeout(r, ESPERA_REINTENTO_MS)); continue; }
        const e = new Error('El asistente está ocupado en este momento. Intenta de nuevo en un minuto.');
        e.codigo = 503;
        throw e;
      }
      if (!res.ok) throw new Error(datos?.error?.message || `Gemini respondió ${res.status}`);
      const texto = datos?.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('').trim();
      if (!texto) throw new Error('Gemini no devolvió texto');
      return texto;
    } catch (err) {
      if (err.name === 'AbortError') {
        const e = new Error('El asistente tardó demasiado en responder. Intenta de nuevo.');
        e.codigo = 504;
        throw e;
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }
};

/**
 * Devuelve { pasos, fuentes, generico }.
 * `fuentes` son los documentos usados; `generico` indica que no hubo material.
 */
export const pasosParaProblema = async (problemaCrudo, idEmpleado, historial = [], { esAdmin = false } = {}) => {
  if (!configurado()) {
    const e = new Error('El asistente no está configurado (falta GEMINI_API_KEY).');
    e.codigo = 503;
    throw e;
  }
  if (!dentroDeLimite(idEmpleado)) {
    const e = new Error('Llegaste al límite de consultas por hora. Intenta más tarde.');
    e.codigo = 429;
    throw e;
  }
  const problema = sanitizar(problemaCrudo);
  const fuentes = await fuentesPara(problema);
  const bloqueFuentes = fuentes.length
    ? fuentes.map((f, i) => `FUENTE ${i + 1} (${f.titulo}):\n${String(f.cuerpo || f.resumen || '').slice(0, MAX_CARACTERES_FUENTE)}`).join('\n\n')
    : 'Sin fuentes: no hay artículos relacionados.';
  const previos = historialSeguro(historial);
  const bloqueHistorial = previos.length
    ? `CONVERSACIÓN PREVIA:\n${previos.map(t => `${t.rol === 'usuario' ? 'Usuario' : 'Asistente'}: ${t.texto}`).join('\n')}\n\n`
    : '';
  // El inventario (existencias) solo se envía a administración: el rol Usuario no ve stock.
  let bloqueInventario = '';
  if (esAdmin) {
    try {
      const inv = await inventarioParaAdmin();
      if (inv) bloqueInventario = `${inv}\n\n`;
    } catch (err) {
      console.error('[asistente] No se pudo leer el inventario:', err.message);
    }
  }
  const { pasos, usaFuentes } = interpretarRespuesta(
    await llamarGemini(`ROL: ${esAdmin ? 'administrador' : 'empleado'}\n\n${bloqueHistorial}${bloqueInventario}PROBLEMA:\n${problema}\n\n${bloqueFuentes}`)
  );
  const usadas = usaFuentes ? fuentes : [];
  const usaInventario = Boolean(bloqueInventario);
  return {
    pasos,
    generico: usadas.length === 0 && !usaInventario,
    usaInventario,
    fuentes: usadas.map(f => ({ id: f.id, titulo: f.titulo, tipo: f.tipo })),
  };
};

/**
 * use-pdf-cover.js — Portadas de los manuales.
 *
 * La portada es la página 1 del PDF en JPEG y vive en el SERVIDOR
 * (storage/Manuales/portadas/<id>.jpg), así la ve cualquier usuario sin tener
 * que abrir el manual. Si un manual aún no tiene portada, el navegador de un
 * administrador la genera (generarPortadasPendientes) y la sube una sola vez.
 *
 * @module client/hooks/use-pdf-cover
 * @exports portadaUrl
 * @exports generarPortadasPendientes
 */
import pdfjs, { PDFJS_PARAMS } from '../utils/pdfjs.js';
import { apiUploadBinario, urlProtegido, getToken } from '../services/api-client.js';

/** URL de la portada guardada en el servidor, o null si el manual aún no la tiene. */
export const portadaUrl = (ruta) => (ruta ? urlProtegido(ruta) : null);

/** Dibuja la página 1 del PDF a JPEG (ancho ~320 px). */
async function renderPortada(urlPdf) {
  const t = getToken();
  const res = await fetch(urlPdf, { headers: t ? { Authorization: `Bearer ${t}` } : {} });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = new Uint8Array(await res.arrayBuffer());
  const loadingTask = pdfjs.getDocument({ ...PDFJS_PARAMS, data });
  const pdf = await loadingTask.promise;
  try {
    const page = await pdf.getPage(1);
    const vp0 = page.getViewport({ scale: 1 });
    const scale = Math.max(0.3, Math.min(3, 320 / Math.max(vp0.width, 1)));
    const vp = page.getViewport({ scale });
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(vp.width);
    canvas.height = Math.round(vp.height);
    await page.render({ canvasContext: canvas.getContext("2d"), viewport: vp }).promise;
    return await new Promise((resolve, reject) =>
      canvas.toBlob(b => (b ? resolve(b) : reject(new Error("sin imagen"))), "image/jpeg", 0.8));
  } finally {
    await loadingTask.destroy();
  }
}

// Manuales que ya se están generando en esta pestaña (evita duplicados entre recargas de la lista).
const enCurso = new Set();

/**
 * Genera y sube las portadas que faltan. Secuencial, sin bloquear la pantalla.
 * alGenerar(id_manual, url) se llama por cada portada subida con éxito.
 */
export async function generarPortadasPendientes(manuales, alGenerar) {
  for (const m of manuales) {
    if (m.portada || !m.url || enCurso.has(m.id_manual)) continue;
    enCurso.add(m.id_manual);
    try {
      const blob = await renderPortada(urlProtegido(m.url));
      const r = await apiUploadBinario(`/api/manuales/${m.id_manual}/portada`, blob);
      if (r.ok) {
        const d = await r.json();
        alGenerar(m.id_manual, d.portada);
      }
    } catch {
      /* PDF ilegible o sin conexión: la tarjeta muestra su nombre y se reintenta al recargar */
    } finally {
      enCurso.delete(m.id_manual);
    }
  }
}

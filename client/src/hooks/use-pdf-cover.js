/**
 * use-pdf-cover.js — Portada de un manual, sin descargar el PDF en la lista.
 *
 * La lista ya NO abre cada PDF para dibujar su portada (eso bajaba todos los
 * manuales al entrar). La portada se toma de la caché del navegador, que se
 * llena la primera vez que alguien ABRE el manual (ver guardarPortadaDesdePdf
 * en PdfViewer). Mientras no exista, la tarjeta muestra su nombre.
 *
 * @module client/hooks/use-pdf-cover
 * @exports usePdfCover
 * @exports guardarPortadaDesdePdf
 */
import { useState } from "react";

const PREFIJO = "ptp_portada:";

/** Clave sin el token (?t=...), para que la portada sobreviva a un nuevo inicio de sesión. */
export const claveDePortada = (url) => PREFIJO + String(url || "").split("?")[0];

function leerPortada(url) {
  try { return localStorage.getItem(claveDePortada(url)); } catch { return null; }
}

/** Dibuja la página 1 (ancho 140 px) y la guarda. No bloquea la pantalla. */
export async function guardarPortadaDesdePdf(pdf, url) {
  try {
    if (leerPortada(url)) return;
    const page = await pdf.getPage(1);
    const vp0  = page.getViewport({ scale: 1 });
    const scale = Math.max(0.5, Math.min(3, 140 / Math.max(vp0.width, 1)));
    const vp = page.getViewport({ scale });
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(vp.width);
    canvas.height = Math.round(vp.height);
    await page.render({ canvasContext: canvas.getContext("2d"), viewport: vp }).promise;
    localStorage.setItem(claveDePortada(url), canvas.toDataURL("image/jpeg", 0.8));
  } catch { /* sin espacio o PDF no legible: la tarjeta sigue con su nombre */ }
}

/** Portada guardada o null. Nunca descarga el PDF. */
export function usePdfCover(url) {
  const [imgSrc] = useState(() => (url ? leerPortada(url) : null));
  return { imgSrc, loading: false };
}

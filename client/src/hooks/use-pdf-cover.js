/**
 * use-pdf-cover.js
 *
 * Hook que genera con pdf.js la miniatura de la primera página de un PDF para
 * usarla como portada de un manual cuando no hay imagen precalculada.
 *
 * Export: usePdfCover(url) → { cover, cargando, error }
 * Usa utils/pdfjs.js (worker de pdfjs-dist) y libera el documento al
 *    desmontar.
 *
 * @module client/hooks/use-pdf-cover
 * @requires react
 * @requires ../services/api-client.js
 * @requires ../utils/pdfjs.js
 * @exports usePdfCover
 */
import { useEffect, useState, useRef } from "react";
import { getToken } from '../services/api-client.js';
import pdfjs, { PDFJS_PARAMS } from '../utils/pdfjs.js';

const cache    = new Map(); // url → objectURL | null
const inflight = new Map(); // url → Promise

// Portadas ya dibujadas, guardadas en el navegador: al volver a la página no
// se vuelve a descargar ni a renderizar ningún PDF.
const LS_PREFIX = "ptp_portada:";
function leerPortada(url) { try { return localStorage.getItem(LS_PREFIX + url); } catch { return null; } }
function guardarPortada(url, dataUrl) {
  try { localStorage.setItem(LS_PREFIX + url, dataUrl); } catch { /* sin espacio o modo privado */ }
}

async function renderCover(url) {
  if (cache.has(url))    return cache.get(url);
  if (inflight.has(url)) return inflight.get(url);
  const guardada = leerPortada(url);
  if (guardada) { cache.set(url, guardada); return guardada; }

  const promise = (async () => {
    try {
      const token   = getToken();
      const headers = token ? { Authorization: `Bearer ${token}` } : {};
      const res     = await fetch(url, { headers });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = new Uint8Array(await res.arrayBuffer());

      // Deshabilitar worker para evitar problemas de contexto en miniaturas
      const task = pdfjs.getDocument({ 
        ...PDFJS_PARAMS, 
        data,
        useWorker: false 
      });
      const pdf  = await task.promise;
      const page = await pdf.getPage(1);
      const vp0  = page.getViewport({ scale: 1 });
      
      // Calcular escala segura con límites
      const targetWidth = 140;
      const scale = Math.max(0.5, Math.min(3, targetWidth / Math.max(vp0.width, 1)));
      const vp   = page.getViewport({ scale });

      const canvas  = document.createElement("canvas");
      const dpr     = window.devicePixelRatio || 1;
      canvas.width  = Math.round(vp.width * dpr);
      canvas.height = Math.round(vp.height * dpr);
      canvas.style.width  = `${vp.width}px`;
      canvas.style.height = `${vp.height}px`;
      
      const ctx = canvas.getContext("2d");
      ctx.scale(dpr, dpr);
      
      await page.render({ canvasContext: ctx, viewport: vp }).promise;
      await task.destroy();

      const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
      guardarPortada(url, dataUrl);
      cache.set(url, dataUrl);
      return dataUrl;
    } catch (err) {
      console.error("[usePdfCover] Error rendering cover:", err);
      cache.set(url, null);
      return null;
    } finally {
      inflight.delete(url);
    }
  })();

  inflight.set(url, promise);
  return promise;
}

export function usePdfCover(url, containerRef) {
  const [imgSrc,  setImgSrc]  = useState(() => cache.get(url) ?? null);
  const [loading, setLoading] = useState(!cache.has(url));
  const triggered = useRef(false);
  const cancelled = useRef(false);

  useEffect(() => {
    if (!url) return;
    if (cache.has(url)) { setImgSrc(cache.get(url)); setLoading(false); return; }

    const trigger = () => {
      if (triggered.current) return;
      triggered.current = true;
      cancelled.current = false;
      renderCover(url).then(src => { 
        if (!cancelled.current) { 
          setImgSrc(src); 
          setLoading(false); 
        } 
      });
    };

    const el = containerRef?.current;
    if (el && "IntersectionObserver" in window) {
      const obs = new IntersectionObserver(([e]) => {
        if (e.isIntersecting) { obs.disconnect(); trigger(); }
      }, { rootMargin: "300px" });
      obs.observe(el);
      return () => { 
        cancelled.current = true;
        obs.disconnect(); 
      };
    }
    trigger();
    return () => { cancelled.current = true; };
  }, [url, containerRef]);

  return { imgSrc, loading };
}

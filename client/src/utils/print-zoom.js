/**
 * print-zoom.js
 *
 * Lógica de la vista previa de impresión compartida por todos los reportes
 * (/print/*): zoom (75 %, 100 %, 125 %, ajustar al ancho) y contador
 * "Página X de Y", calculado con la altura real del documento y su orientación.
 * El zoom solo afecta la pantalla: al imprimir el documento sale a 100 %.
 *
 * La barra se pinta con PrintToolbar (components/PrintShared.tsx).
 *
 * @module client/utils/print-zoom
 * @exports usePreviewZoom
 * @exports PRESETS_ZOOM
 */
import { useEffect, useState } from "react";

export const PRESETS_ZOOM = [0.75, 1, 1.25];
const ANCHO_CARTA_PX = 816;            // 8.5in a 96 dpi
const ALTO_CARTA_PX = 1056;            // 11in a 96 dpi (carta vertical)
const ALTO_CARTA_HORIZ_PX = 816;       // 8.5in (carta horizontal)

export function usePreviewZoom() {
  const [zoom, setZoom] = useState(1);
  const [pagina, setPagina] = useState("");

  // El zoom se aplica al documento vía la variable CSS --pr-zoom (ver print-report.css).
  useEffect(() => {
    document.documentElement.style.setProperty("--pr-zoom", String(zoom));
  }, [zoom]);

  useEffect(() => {
    const calcular = () => {
      const root = document.querySelector(".pr-root");
      if (!root) { setPagina(""); return; }
      const rect = root.getBoundingClientRect();
      const horizontal = root.classList.contains("pr-landscape");
      const hoja = (horizontal ? ALTO_CARTA_HORIZ_PX : ALTO_CARTA_PX) * zoom;
      const inicio = rect.top + window.scrollY;
      const total = Math.max(1, Math.ceil(rect.height / hoja - 0.01));
      const referencia = window.scrollY + window.innerHeight / 2;
      const actual = Math.min(total, Math.max(1, Math.floor((referencia - inicio) / hoja) + 1));
      setPagina(`Página ${actual} de ${total}`);
    };
    calcular();
    window.addEventListener("scroll", calcular, { passive: true });
    window.addEventListener("resize", calcular);
    // Re-calcula cuando el contenido termina de renderizarse (datos asíncronos).
    const observador = new MutationObserver(calcular);
    observador.observe(document.body, { childList: true, subtree: true });
    return () => {
      window.removeEventListener("scroll", calcular);
      window.removeEventListener("resize", calcular);
      observador.disconnect();
    };
  }, [zoom]);

  const ajustar = () => {
    const disponible = Math.max(200, window.innerWidth - 48);
    setZoom(Math.round(Math.min(1, disponible / ANCHO_CARTA_PX) * 100) / 100);
  };

  return { zoom, setZoom, ajustar, pagina };
}

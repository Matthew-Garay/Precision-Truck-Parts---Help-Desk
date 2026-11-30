/**
 * print-zoom.js
 *
 * Control de zoom para las vistas previas de impresión (/print/*).
 * Solo afecta la pantalla: al imprimir el zoom vuelve a 100 % para que el
 * documento salga con la escala exacta del diseño.
 *
 * Uso: iniciarZoomImpresion() una sola vez al arrancar la app. No hace nada
 * fuera de /print/.
 *
 * @module client/utils/print-zoom
 * @exports iniciarZoomImpresion
 */

const PASO = 0.1;
const MIN = 0.5;
const MAX = 2;
const BASE = 1;
const ANCHO_CARTA_PX = 816; // 8.5in a 96 dpi

export function iniciarZoomImpresion() {
  if (typeof window === "undefined" || !window.location.pathname.startsWith("/print/")) return;
  if (document.getElementById("pr-zoom-bar")) return;

  let zoom = 1;

  const style = document.createElement("style");
  style.textContent = `
    @media screen {
      .pr-root { zoom: var(--pr-zoom, 1); }
    }
    @media print {
      .pr-root { zoom: 1 !important; }
      #pr-zoom-bar { display: none !important; }
    }
    #pr-zoom-bar {
      position: fixed; right: 16px; bottom: 16px; z-index: 1000;
      display: flex; align-items: center; gap: 4px;
      background: #000000; color: #ffffff; border-radius: 999px;
      padding: 6px 8px; box-shadow: 0 4px 16px rgba(0,0,0,0.35);
      font: 700 12px/1 system-ui, "Segoe UI", sans-serif;
    }
    #pr-zoom-bar button {
      background: transparent; color: #ffffff; border: 1px solid #ffffff;
      border-radius: 999px; min-width: 30px; height: 28px; padding: 0 10px;
      font: inherit; cursor: pointer;
    }
    #pr-zoom-bar button:hover { background: #ffffff; color: #000000; }
    #pr-zoom-bar button:disabled { opacity: 0.4; cursor: not-allowed; }
    #pr-zoom-bar .pr-zoom-valor { min-width: 52px; text-align: center; }
  `;
  document.head.appendChild(style);

  const barra = document.createElement("div");
  barra.id = "pr-zoom-bar";
  barra.setAttribute("role", "group");
  barra.setAttribute("aria-label", "Zoom de la vista previa");
  barra.innerHTML = `
    <button type="button" data-accion="menos" aria-label="Alejar">−</button>
    <span class="pr-zoom-valor" aria-live="polite"></span>
    <button type="button" data-accion="mas" aria-label="Acercar">+</button>
    <button type="button" data-accion="ajustar" aria-label="Ajustar al ancho">Ajustar</button>
  `;
  document.body.appendChild(barra);

  const valor = barra.querySelector(".pr-zoom-valor");
  const btnMenos = barra.querySelector('[data-accion="menos"]');
  const btnMas = barra.querySelector('[data-accion="mas"]');

  const aplicar = (nuevo) => {
    zoom = Math.round(Math.min(MAX, Math.max(MIN, nuevo)) * 100) / 100;
    document.documentElement.style.setProperty("--pr-zoom", String(zoom));
    valor.textContent = `${Math.round(zoom * 100)}%`;
    btnMenos.disabled = zoom <= MIN;
    btnMas.disabled = zoom >= MAX;
  };

  barra.addEventListener("click", (e) => {
    const accion = e.target.closest("button")?.dataset.accion;
    if (accion === "menos") aplicar(zoom - PASO);
    if (accion === "mas") aplicar(zoom + PASO);
    if (accion === "ajustar") {
      const disponible = Math.max(200, window.innerWidth - 48);
      aplicar(Math.min(BASE, disponible / ANCHO_CARTA_PX));
    }
  });

  aplicar(BASE);
}

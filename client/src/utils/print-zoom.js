/**
 * print-zoom.js
 *
 * Barra fija de la vista previa de impresión (/print/*): zoom (75 %, 100 %,
 * 125 %, ajustar al ancho) y contador "Página X de Y".
 * La hoja se muestra sobre un lienzo neutro con sombra sutil, para ver dónde
 * empieza y termina cada página. Todo esto es solo de pantalla: al imprimir
 * el zoom vuelve a 100 % y la barra desaparece.
 *
 * Uso: iniciarZoomImpresion() una sola vez al arrancar la app. No hace nada
 * fuera de /print/.
 *
 * @module client/utils/print-zoom
 * @exports iniciarZoomImpresion
 */

const PRESETS = [0.75, 1, 1.25];
const MIN = 0.5;
const MAX = 2;
const ANCHO_CARTA_PX = 816;        // 8.5in a 96 dpi
const ALTO_CARTA_PX = 1056;        // 11in a 96 dpi
const ALTO_CARTA_HORIZ_PX = 816;   // 8.5in: hoja horizontal

export function iniciarZoomImpresion() {
  if (typeof window === "undefined" || !window.location.pathname.startsWith("/print/")) return;
  if (document.getElementById("pr-zoom-bar")) return;

  let zoom = 1;

  const style = document.createElement("style");
  style.textContent = `
    @media screen {
      body { background: #e5e7eb !important; }
      .pr-root {
        zoom: var(--pr-zoom, 1);
        background: #ffffff;
        margin: 24px auto 96px;
        box-shadow: 0 1px 3px rgba(0,0,0,0.12), 0 8px 24px rgba(0,0,0,0.10);
      }
    }
    @media print {
      .pr-root { zoom: 1 !important; margin: 0 !important; box-shadow: none !important; }
      #pr-zoom-bar { display: none !important; }
    }
    #pr-zoom-bar {
      position: fixed; left: 0; right: 0; bottom: 0; z-index: 1000;
      display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap;
      gap: 8px 12px; padding: 8px 16px;
      background: #000000; color: #ffffff;
      font: 700 12px/1 system-ui, "Segoe UI", sans-serif;
      box-shadow: 0 -2px 8px rgba(0,0,0,0.25);
    }
    #pr-zoom-bar .pr-zoom-grupo { display: flex; align-items: center; gap: 6px; }
    #pr-zoom-bar button {
      background: transparent; color: #ffffff; border: 1px solid #ffffff;
      border-radius: 6px; min-width: 52px; height: 28px; padding: 0 10px;
      font: inherit; cursor: pointer;
    }
    #pr-zoom-bar button:hover { background: #ffffff; color: #000000; }
    #pr-zoom-bar button[aria-pressed="true"] { background: #ffffff; color: #000000; }
    #pr-zoom-bar .pr-zoom-pagina { font-variant-numeric: tabular-nums; opacity: 0.9; }
  `;
  document.head.appendChild(style);
  document.documentElement.style.setProperty("--pr-zoom", "1");

  const barra = document.createElement("div");
  barra.id = "pr-zoom-bar";
  barra.setAttribute("role", "toolbar");
  barra.setAttribute("aria-label", "Controles de la vista previa");
  barra.innerHTML = `
    <span class="pr-zoom-pagina" aria-live="polite"></span>
    <div class="pr-zoom-grupo" role="group" aria-label="Zoom">
      ${PRESETS.map((p) => `<button type="button" data-zoom="${p}">${Math.round(p * 100)}%</button>`).join("")}
      <button type="button" data-accion="ajustar">Ajustar</button>
    </div>
  `;
  document.body.appendChild(barra);

  const pagina = barra.querySelector(".pr-zoom-pagina");

  // Altura de la hoja en píxeles CSS, según la orientación del documento.
  const alturaHoja = () => {
    const root = document.querySelector(".pr-root");
    const horizontal = !!root && root.classList.contains("pr-landscape");
    return horizontal ? ALTO_CARTA_HORIZ_PX : ALTO_CARTA_PX;
  };

  // Calcula "Página X de Y" a partir de la altura real del documento y del scroll.
  const actualizarPagina = () => {
    const root = document.querySelector(".pr-root");
    if (!root) { pagina.textContent = ""; return; }
    const rect = root.getBoundingClientRect();
    const inicio = rect.top + window.scrollY;
    const hoja = alturaHoja() * zoom;
    const total = Math.max(1, Math.ceil(rect.height / hoja - 0.01));
    const referencia = window.scrollY + window.innerHeight / 2;
    const actual = Math.min(total, Math.max(1, Math.floor((referencia - inicio) / hoja) + 1));
    pagina.textContent = `Página ${actual} de ${total}`;
  };

  const aplicar = (nuevo) => {
    zoom = Math.round(Math.min(MAX, Math.max(MIN, nuevo)) * 100) / 100;
    document.documentElement.style.setProperty("--pr-zoom", String(zoom));
    barra.querySelectorAll("[data-zoom]").forEach((b) => {
      b.setAttribute("aria-pressed", String(Math.abs(Number(b.dataset.zoom) - zoom) < 0.001));
    });
    actualizarPagina();
  };

  barra.addEventListener("click", (e) => {
    const btn = e.target.closest("button");
    if (!btn) return;
    if (btn.dataset.zoom) aplicar(Number(btn.dataset.zoom));
    if (btn.dataset.accion === "ajustar") {
      const disponible = Math.max(200, window.innerWidth - 48);
      aplicar(Math.min(1, disponible / ANCHO_CARTA_PX));
    }
  });

  window.addEventListener("scroll", actualizarPagina, { passive: true });
  window.addEventListener("resize", actualizarPagina);

  // El contenido puede terminar de renderizarse después (datos asíncronos).
  // Ignora las mutaciones de la propia barra: actualizar su texto no debe disparar otro cálculo.
  const observador = new MutationObserver((mutaciones) => {
    if (mutaciones.every((m) => barra.contains(m.target))) return;
    actualizarPagina();
  });
  observador.observe(document.body, { childList: true, subtree: true });

  aplicar(1);
}

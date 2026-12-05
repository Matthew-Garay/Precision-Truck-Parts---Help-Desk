/**
 * tipografia.js
 *
 * Escala tipográfica ÚNICA de todo el frontend (estándar 2026-11-15,
 * reducida 1 px por nivel a petición del usuario).
 * Antes convivían 18 tamaños distintos (de 5 a 24 px) sin criterio: una
 * misma pantalla mezclaba hasta 13 tamaños. Toda pantalla nueva o modificada
 * debe usar estos tokens en lugar de números sueltos.
 *
 *   Token        px   Uso
 *   etiqueta      9   rótulos en MAYÚSCULAS, encabezados de tabla, chips, contadores
 *   secundario   10   fechas, correos, ayudas, metadatos, texto de apoyo
 *   cuerpo       11   texto general, celdas de tabla, campos de formulario
 *   enfasis      12   nombres destacados, botones principales, títulos de tarjeta
 *   subtitulo    13   títulos de modal y de sección
 *   titulo       16   título de página
 *   kpi          18   cifras grandes de indicadores (KPI, reloj, stock destacado)
 *
 * Los valores son variables CSS (assets/design-system.css): cada token suma
 * --fs-boost (1 px, igual en escritorio y en teléfono) a los px de la tabla.
 * En estilos en línea:  style={{ fontSize: FS.cuerpo }}
 * En clases Tailwind:   className={FS_TAILWIND.cuerpo}
 *
 * Excepciones intencionales: hojas de impresión (components/print, pages/print),
 * los íconos "PDF" dibujados con texto y el campo del código de verificación.
 *
 * @module client/utils/tipografia
 * @exports FS
 * @exports FS_TAILWIND
 */
export const FS = Object.freeze({
  etiqueta:   "calc(9px + var(--fs-boost))",
  secundario: "calc(10px + var(--fs-boost))",
  cuerpo:     "calc(11px + var(--fs-boost))",
  enfasis:    "calc(12px + var(--fs-boost))",
  subtitulo:  "calc(13px + var(--fs-boost))",
  titulo:     "calc(16px + var(--fs-boost))",
  kpi:        "calc(18px + var(--fs-boost))",
});

/** Equivalencias en clases de Tailwind (mismos tamaños que FS). */
export const FS_TAILWIND = Object.freeze({
  etiqueta:   "text-[calc(9px+var(--fs-boost))]",
  secundario: "text-[calc(10px+var(--fs-boost))]",
  cuerpo:     "text-[calc(11px+var(--fs-boost))]",
  enfasis:    "text-[calc(12px+var(--fs-boost))]",
  subtitulo:  "text-[calc(13px+var(--fs-boost))]",
  titulo:     "text-[calc(16px+var(--fs-boost))]",
  kpi:        "text-[calc(18px+var(--fs-boost))]",
});

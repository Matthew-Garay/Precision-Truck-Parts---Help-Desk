/**
 * PrintShared.tsx — Componentes base compartidos por todos los PDFs del sistema
 * Todos los layouts de impresión importan desde aquí para garantizar consistencia visual.
 *
 * @module client/components/PrintShared
 * @requires react
 * @requires ../utils/tipografia.js
 * @requires ./print/print-report.css
 * @exports PRIO_META
 * @exports ESTATUS_META
 * @exports fmt
 * @exports nowFechaGen
 * @exports PageSize
 * @exports Badge
 * @exports Stars
 * @exports PageHeader
 * @exports PageFooter
 * @exports Section
 * @exports DataGrid
 * @exports KpiStrip
 * @exports ReporteTable
 * @exports Firma
 * @exports LoadingPrint
 * @exports ErrorPrint
 */
import { useEffect } from "react";
import { FS } from '../utils/tipografia.js';
import { fechaCorta, fechaHora, hora } from '../utils/fechas.js';
import './print/print-report.css';
import { usePreviewZoom, PRESETS_ZOOM } from '../utils/print-zoom.js';

/* ── Tipos ─────────────────────────────────────────────────────── */
export interface BadgeMeta { bg: string; color: string; border: string; icon?: string; }

/* ── Catálogos de colores ───────────────────────────────────────── */
/* ── Catálogos de color ───────────────────────────────────────────────
   Documento en BLANCO Y NEGRO: el estado/prioridad se comunica con la
   Sin íconos ni checks: el estado se comunica solo con la etiqueta de
   etiqueta y con chips sólidos o contorneados. Sin color ni íconos:
   "Urgente" y "Resuelto" se distinguen con chip sólido en negro puro. */
export const PRIO_META: Record<string, BadgeMeta & { label: string }> = {
  Urgente: { label: "URGENTE", bg: "#FEF2F2", color: "#DC2626", border: "#FECACA" },
  Alta:    { label: "ALTA",    bg: "#FFFBEB", color: "#D97706", border: "#FDE68A" },
  Media:   { label: "MEDIA",   bg: "#F1F5F9", color: "#475569", border: "#E2E8F0" },
  Baja:    { label: "BAJA",    bg: "#F1F5F9", color: "#475569", border: "#E2E8F0" },
};

export const ESTATUS_META: Record<string, BadgeMeta> = {
  "Resuelto":    { bg: "#F0FDF4", color: "#16A34A", border: "#BBF7D0" },
  "En proceso":  { bg: "#FFF7ED", color: "#EA580C", border: "#FED7AA" },
  "Pendiente":   { bg: "#F1F5F9", color: "#475569", border: "#E2E8F0" },
  "No Resuelto": { bg: "#FEF2F2", color: "#DC2626", border: "#FECACA" },
  "Rechazado":   { bg: "#FEF2F2", color: "#DC2626", border: "#FECACA" },
  "Cancelado":   { bg: "#F1F5F9", color: "#475569", border: "#E2E8F0" },
};

/* ── Helpers de formato ─────────────────────────────────────────── */
/* Mismo formato día/mes/año que el resto del sistema (utils/fechas.js). */
export const fmt = {
  fechaCorta: (d: string) => fechaCorta(d),
  hora:       (d: string) => hora(d),
  fechaHora:  (d: string) => fechaHora(d, { sep: " · " }),
};

export function nowFechaGen(): string {
  return fmt.fechaHora(new Date().toISOString());
}

/* ── PageSize: orientación de la hoja ───────────────────────────────
   Carta vertical (portrait) es el default global del CSS.
   Las vistas con tablas anchas (inventario, reportes) renderizan
   <PageSize landscape /> para inyectar su propio @page al final del
   <head>, que gana por cascada en Chrome/Edge. Se limpia al desmontar. */
export function PageSize({ landscape = false }: { landscape?: boolean }) {
  useEffect(() => {
    const el = document.createElement("style");
    el.setAttribute("data-pr-pagesize", landscape ? "landscape" : "portrait");
    el.textContent = landscape
      ? "@media print { @page { size: letter landscape; margin: 0; } }"
      : "@media print { @page { size: letter portrait; margin: 0; } }";
    document.head.appendChild(el);
    return () => { el.remove(); };
  }, [landscape]);
  return null;
}

/* ── Badge ──────────────────────────────────────────────────────── */
export function Badge({ label, bg, color, border, icon }: BadgeMeta & { label: string }) {
  return (
    <span className="pr-badge" style={{ background: bg, color, border: `1px solid ${border}` }}>
      {icon && <span>{icon}</span>}
      {label}
    </span>
  );
}

/* ── Stars ──────────────────────────────────────────────────────── */
export function Stars({ n, size = 13 }: { n: number; size?: number }) {
  return (
    <span className="pr-stars">
      {[1,2,3,4,5].map(i => (
        <svg key={i} width={size} height={size} viewBox="0 0 24 24"
          fill={i <= n ? "#000000" : "none"}
          stroke="#000000"
          strokeWidth="1.5">
          <polygon points="12,2 15.09,8.26 22,9.27 17,14.14 18.18,21.02 12,17.77 5.82,21.02 7,14.14 2,9.27 8.91,8.26" />
        </svg>
      ))}
    </span>
  );
}

/* Nombre legal de la empresa: aparece en encabezados y pies de TODOS los reportes.
   No va en las líneas de firma. */
export const NOMBRE_LEGAL = "PRECISION TRUCK PARTS, PARTS AND ACCESORIES, S.A. DE C.V.";

/* ── PageHeader ─────────────────────────────────────────────────── */
export function PageHeader({ titulo, subtitulo, dept, metaRows, logoSrc = "/assets/img/log.png", destacado = false }: {
  titulo: string;
  subtitulo?: string;
  dept?: string;
  metaRows: { label: string; value: React.ReactNode; mono?: boolean }[];
  logoSrc?: string;
  /* destacado: logo más grande (reportes para dirección) */
  destacado?: boolean;
}) {
  return (
    <header className="pr-page-header">
      <div className={destacado ? "pr-header-logo pr-header-logo--hero" : "pr-header-logo"}>
        <img src={logoSrc} alt="Precision Truck Parts" className="pr-logo-img" />
      </div>
      <div className="pr-header-center">
        {titulo    && <span className="pr-header-doc">{titulo}</span>}
        <span className="pr-header-company">{NOMBRE_LEGAL}</span>
        {(subtitulo || dept) && (
          <span className="pr-header-dept">{subtitulo ?? dept}</span>
        )}
      </div>
      <div className="pr-header-meta">
        {metaRows.map(({ label, value, mono }) => (
          <div key={label} className="pr-header-meta-row">
            <span className="pr-micro-label">{label}</span>
            {mono
              ? <span className="pr-folio">{value}</span>
              : <span className="pr-header-fecha">{value}</span>
            }
          </div>
        ))}
      </div>
    </header>
  );
}

/* ── PageFooter ─────────────────────────────────────────────────── */
export function PageFooter({ right, logoSrc = "/assets/img/log.png" }: { right: string; logoSrc?: string }) {
  return (
    <footer className="pr-page-footer">
      {logoSrc && (
        <span className="pr-footer-logo-wrap">
          <img src={logoSrc} alt="Precision Truck Parts" className="pr-footer-logo" />
        </span>
      )}
      <span className="pr-footer-center-text">{NOMBRE_LEGAL}</span>
      <span className="pr-footer-side pr-footer-right-text">{right}</span>
    </footer>
  );
}

/* ── PrintToolbar: cabecera de documento para la vista previa (todos los reportes) ──
   Bloque de documento a la izquierda (etiqueta, título y página);
   zoom, controles propios (children), cerrar e imprimir a la derecha. */
export function PrintToolbar({ titulo, listo = true, children }: { titulo: string; listo?: boolean; children?: React.ReactNode }) {
  const { zoom, setZoom, ajustar, pagina } = usePreviewZoom();
  return (
    <header className="pr-toolbar">
      <div className="pr-toolbar-izq">
        <img src="/assets/img/log.png" alt="Precision Truck Parts" className="pr-toolbar-logo" />
        <span className="pr-toolbar-sep" aria-hidden="true" />
      <div className="pr-toolbar-doc">
        <span className="pr-toolbar-eyebrow">Vista previa</span>
        <span className="pr-toolbar-title">{titulo}</span>
      </div>
      </div>
      <div className="pr-toolbar-acciones">
        {children}
        <span className="pr-toolbar-pagina" aria-live="polite">{pagina}</span>
        <div className="pr-zoom-grupo" role="group" aria-label="Zoom de la vista previa">
          {PRESETS_ZOOM.map(p => {
            const activo = Math.abs(zoom - p) < 0.001;
            return (
              <button key={p} type="button" aria-pressed={activo}
                className={`pr-zoom-btn${activo ? " pr-zoom-btn--activo" : ""}`}
                onClick={() => setZoom(p)}>{Math.round(p * 100)}%</button>
            );
          })}
          <button type="button" className="pr-zoom-btn" onClick={ajustar}>Ajustar</button>
        </div>
        <span className="pr-toolbar-sep" aria-hidden="true" />
        <button className="pr-btn pr-btn--outline" onClick={() => window.close()}>Cerrar</button>
        <button className="pr-btn pr-btn--primary" disabled={!listo} onClick={() => window.print()}>
          {listo ? "Imprimir / Guardar PDF" : "Cargando…"}
        </button>
      </div>
    </header>
  );
}

/* ── Section ────────────────────────────────────────────────────── */
export function Section({ title, children, noPad }: { title: string; children: React.ReactNode; noPad?: boolean }) {
  return (
    <section className="pr-section">
      <div className="pr-section-hdr">
        <span className="pr-section-title">{title}</span>
      </div>
      <div className={noPad ? undefined : "pr-section-body"}>{children}</div>
    </section>
  );
}

/* ── DataGrid ───────────────────────────────────────────────────── */
export function DataGrid({ items }: {
  items: { label: string; value: React.ReactNode; wide?: boolean; half?: boolean }[];
}) {
  return (
    <div className="pr-data-grid">
      {items.map(({ label, value, wide, half }, i) => (
        <div key={i} className={`pr-data-cell${wide ? " wide" : ""}${half ? " half" : ""}`}>
          <span className="pr-micro-label">{label}</span>
          <span className="pr-data-val">{value || "—"}</span>
        </div>
      ))}
    </div>
  );
}

/* ── KpiStrip ───────────────────────────────────────────────────── */
export function KpiStrip({ items }: { items: { label: string; value: string | number; color: string }[] }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: `repeat(${items.length}, 1fr)`, gap: 5, marginBottom: 8 }}>
      {items.map(({ label, value, color }) => (
        <div key={label} className="pr-data-cell" style={{ borderTop: `2.5px solid ${color}` }}>
          <span className="pr-micro-label">{label}</span>
          <span style={{ fontSize: "13pt", fontWeight: 900, color, lineHeight: 1.1, marginTop: 2, display: "block" }}>{value}</span>
        </div>
      ))}
    </div>
  );
}

/* ── ReporteTable ───────────────────────────────────────────────── */
export function ReporteTable({ headers, rows, colWidths }: {
  headers: string[];
  rows: React.ReactNode[][];
  colWidths?: string[];
}) {
  return (
    <div className="pr-reporte-table-wrap" style={{ flex: 1, display: "flex", flexDirection: "column", marginBottom: 0 }}>
      <table style={{ width: "100%", borderCollapse: "collapse", tableLayout: "auto" }}>
        {colWidths && (
          <colgroup>
            {colWidths.map((w, i) => <col key={i} style={{ width: w }} />)}
          </colgroup>
        )}
        <thead>
          <tr style={{ background: "var(--pr-light)" }}>
            {headers.map(h => (
              <th key={h} style={{
                padding: "5px 6px", textAlign: "left", fontSize: "var(--pr-fs-th)", fontWeight: 900,
                textTransform: "uppercase", letterSpacing: "0.12em", color: "var(--pr-ink)",
                whiteSpace: "nowrap", borderBottom: "1px solid var(--pr-ink)",
              }}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td colSpan={headers.length} style={{ padding: 12, textAlign: "center", color: "var(--pr-faint)", fontSize: "7pt", fontStyle: "italic" }}>
                Sin registros en el período seleccionado.
              </td>
            </tr>
          ) : rows.map((cells, i) => (
            <tr key={i} style={{ background: i % 2 === 0 ? "#fff" : "var(--pr-surface)", borderBottom: "1px solid var(--pr-hair)" }}>
              {cells.map((cell, j) => (
                <td key={j} style={{ padding: "3px 6px", verticalAlign: "top", fontSize: "6.5pt", wordBreak: "break-word", overflowWrap: "break-word" }}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ── Firma ──────────────────────────────────────────────────────── */
/* placeholder=true imprime el texto en gris cursiva (persona "aun no
   definida"): sirve para estados como "Pendiente de entrega". */
export function Firma({ nombre, rol, placeholder = false }: {
  nombre: string;
  rol: string;
  placeholder?: boolean;
}) {
  return (
    <div className="pr-signature">
      <div className="pr-signature-area" />
      <div className="pr-signature-line" />
      <span
        className="pr-signature-name"
        style={placeholder ? { fontWeight: 400, fontStyle: "italic", color: "var(--pr-faint)" } : undefined}
      >
        {nombre?.trim() ? nombre : "\u00a0"}
      </span>
      <span className="pr-signature-role">{rol}</span>
    </div>
  );
}

/* ── LoadingPrint / ErrorPrint (estados de página) ──────────────── */
export function LoadingPrint() {
  return (
    <div style={{ fontFamily: "'Inter','Segoe UI',sans-serif", padding: 48, display: "flex", alignItems: "center", gap: 14, color: "#000000", fontSize: FS.subtitulo }}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#000000" strokeWidth="2.5" strokeLinecap="round"
        style={{ flexShrink: 0, animation: "pr-spin 0.9s linear infinite" }}>
        <path d="M21 12a9 9 0 1 1-6.219-8.56"/>
      </svg>
      <style>{`@keyframes pr-spin { to { transform: rotate(360deg); } }`}</style>
      Preparando reporte para imprimir…
    </div>
  );
}

export function ErrorPrint({ message }: { message: string }) {
  return (
    <div style={{ fontFamily: "sans-serif", padding: 40, color: "#000000", display: "flex", flexDirection: "column", gap: 8 }}>
      <strong style={{ fontSize: FS.subtitulo }}>No se pudo cargar el reporte</strong>
      <span style={{ fontSize: FS.enfasis, color: "#000000" }}>{message}</span>
      <span style={{ fontSize: FS.cuerpo, color: "#000000", marginTop: 4 }}>
        Verifica que la sesión siga activa y vuelve a intentarlo.
      </span>
    </div>
  );
}

/**
 * Feedback.jsx
 *
 * Sistema de retroalimentacion visual del Design System de Precision HelpDesk.
 * Centraliza todos los componentes de interfaz que comunican estados al usuario.
 *
 * Componentes exportados:
 *
 *   Modal
 *     Dialogo modal con banda de acento superior, header con titulo y boton de cierre,
 *     body con scroll y footer con botones de accion. Soporta modo oscuro via tokens T.
 *     Acepta la prop dirty para mostrar una advertencia si el usuario intenta cerrar
 *     con cambios sin guardar. Se cierra con la tecla Escape.
 *
 *   ModalConfirm
 *     Variante simplificada de Modal para confirmar acciones destructivas.
 *     Muestra un icono de advertencia y un mensaje de confirmacion.
 *
 *   ToastProvider
 *     Proveedor de contexto que gestiona la cola de toasts. Debe envolver el
 *     arbol de componentes que necesiten mostrar notificaciones. Limita la cola
 *     a los ultimos 8 toasts para no saturar la pantalla.
 *
 *   useToast
 *     Hook que retorna el objeto { success, error, warning, info, dismiss }
 *     para disparar toasts desde cualquier componente hijo de ToastProvider.
 *
 *   Tooltip
 *     Tooltip funcional con retraso configurable y 4 posiciones: top, bottom,
 *     left, right. Se activa con hover y foco para accesibilidad.
 *
 *   InlineAlert
 *     Banner de estado inline para mostrar dentro de formularios o secciones.
 *     Soporta los mismos tipos que los toasts: success, error, warning, info.
 *
 * @module client/components/Feedback
 * @requires react
 * @requires lucide-react
 * @requires ../context/toast-context.jsx
 * @requires ../utils/tipografia.js
 * @requires ./LogoModal.jsx
 * @exports Modal
 * @exports ModalConfirm
 * @exports ToastProvider
 * @exports Tooltip
 * @exports InlineAlert
 * @exports useToast
 */
import { useState, useEffect, useRef, useCallback } from "react";
import { X, CheckCircle2, AlertTriangle, XCircle, Info, Loader2 } from "lucide-react";
import { ToastCtx } from '../context/toast-context.jsx';
import { FS } from '../utils/tipografia.js';
import LogoModal from './LogoModal.jsx';
export { useToast } from '../hooks/use-toast.js';

// ── Animaciones inyectadas una sola vez ──────────────────────────
const CSS = `
@keyframes _fb_fadeIn  { from { opacity:0 } to { opacity:1 } }
@keyframes _fb_slideIn { from { opacity:0; transform:translateY(-6px) } to { opacity:1; transform:translateY(0) } }
@keyframes _fb_toastIn { from { opacity:0; transform:translateX(12px) } to { opacity:1; transform:translateX(0) } }
@keyframes _fb_toastOut{ from { opacity:1; transform:translateX(0) } to { opacity:0; transform:translateX(12px) } }
@keyframes _fb_spin    { to { transform:rotate(360deg) } }
._fb_overlay  { animation: _fb_fadeIn  0.15s ease-in-out forwards }
._fb_dialog   { animation: _fb_slideIn 0.15s ease-in-out forwards }
._fb_toastIn  { animation: _fb_toastIn  0.15s ease-in-out forwards }
._fb_toastOut { animation: _fb_toastOut 0.15s ease-in-out forwards }
._fb_spin     { animation: _fb_spin 0.7s linear infinite }
/* Teléfono: los avisos van ABAJO, a lo ancho y compactos, para no tapar el
   encabezado ni la campana. Solo se ven los 3 más recientes. */
@media (max-width: 640px) {
  ._fb_toasts { top: auto !important; right: 10px !important; left: 10px !important;
                bottom: calc(10px + env(safe-area-inset-bottom, 0px)) !important; gap: 4px !important; }
  ._fb_toasts > ._fb_toast:nth-last-child(n+4) { display: none !important; }
  ._fb_toast  { min-width: 0 !important; max-width: none !important; padding: 7px 8px 7px 10px !important; gap: 8px !important;
                box-shadow: 0 4px 16px rgba(0,0,0,0.18) !important; }
  ._fb_toast p { font-size: calc(12px + var(--fs-boost)) !important; line-height: 1.35 !important; }
  ._fb_toast p + p { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
  @keyframes _fb_toastIn { from { opacity:0; transform:translateY(10px) } to { opacity:1; transform:translateY(0) } }
  @keyframes _fb_toastOut{ from { opacity:1; transform:translateY(0) } to { opacity:0; transform:translateY(10px) } }
}
`;
if (typeof document !== "undefined" && !document.getElementById("__fb_css")) {
  const s = document.createElement("style");
  s.id = "__fb_css";
  s.textContent = CSS;
  document.head.appendChild(s);
}

// ── Tokens internos ──────────────────────────────────────────────
function tk(T) {
  const d = T?.isDark;
  return {
    bg:         d ? "#161B22"               : "#FFFFFF",
    bgFooter:   d ? "#1a2030"               : "#F8FAFC",
    border:     d ? "rgba(255,255,255,0.07)" : "#e8ecf0",
    borderBtn:  d ? "rgba(255,255,255,0.14)" : "#CBD5E1",
    text:       T?.text     ?? (d ? "#E6EDF3" : "#334155"),
    textMain:   T?.text     ?? (d ? "#e2e8f0" : "#1a202c"),
    textMuted:  T?.textMuted ?? (d ? "#8b949e" : "#64748b"),
    textFaint:  T?.textFaint ?? (d ? "#8B949E" : "#64748B"),
    textSub:    d ? "#8B949E"               : "#475569",
    ghostHover: d ? "rgba(255,255,255,0.06)" : "#F1F5F9",
    overlay:    d ? "rgba(0,0,0,0.55)"       : "rgba(15,23,42,0.40)",
  };
}

const ORANGE = "#F47920";

// ── Botón reutilizable ───────────────────────────────────────────
function Btn({ label, onClick, disabled, variant = "ghost", color, icon: Icon, T }) {
  const s = tk(T);
  const [hov, setHov] = useState(false);

  const base = {
    display: "inline-flex", alignItems: "center", justifyContent: "center",
    gap: "6px", height: "32px", padding: "0 14px",
    fontSize: FS.enfasis, fontWeight: 500,
    borderRadius: "4px", border: "1px solid transparent",
    cursor: disabled ? "not-allowed" : "pointer",
    opacity: disabled ? 0.5 : 1,
    transition: "background 0.15s, border-color 0.15s, color 0.15s",
    whiteSpace: "nowrap", userSelect: "none",
  };

  const styles = {
    primary: {
      background:  hov && !disabled ? "#D4610A" : (color || ORANGE),
      borderColor: "transparent",
      color:       "#FFFFFF", fontWeight: 600,
    },
    ghost: {
      background:  hov && !disabled ? s.ghostHover : "transparent",
      borderColor: s.borderBtn, color: s.textSub,
    },
    danger: {
      background:  hov && !disabled ? "#B91C1C" : "#DC2626",
      borderColor: "transparent",
      color:       "#FFFFFF", fontWeight: 600,
    },
  };

  return (
    <button
      onClick={onClick} disabled={disabled}
      style={{ ...base, ...styles[variant] }}
      onMouseEnter={() => setHov(true)}
      onMouseLeave={() => setHov(false)}
    >
      {Icon && <Icon size={13} />}
      {label}
    </button>
  );
}

// ================================================================
//  MODAL — usa las clases CSS del design system (hd-modal-*)
// ================================================================
export function Modal({
  T, open, onClose, onConfirm,
  title, children,
  confirmLabel = "Confirmar",
  cancelLabel  = "Cancelar",
  danger       = false,
  loading      = false,
  dirty        = false,
  size         = "md",
  hideFooter   = false,
}) {
  const [warnDirty, setWarnDirty] = useState(false);
  const s = tk(T);
  const maxW = { sm: "380px", md: "520px", lg: "700px" }[size] ?? "520px";

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const fn = (e) => { if (e.key === "Escape") attemptClose(); };
    document.addEventListener("keydown", fn);
    return () => document.removeEventListener("keydown", fn);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, dirty, onClose]);

  if (!open) return null;

  const attemptClose = () => {
    if (dirty) { setWarnDirty(true); return; }
    onClose();
  };

  const isDark = T?.isDark ?? false;

  return (
    <div
      className="_fb_overlay"
      role="presentation"
      style={{
        position: "fixed", inset: 0, zIndex: 1000,
        background: s.overlay,
        display: "flex", alignItems: "center", justifyContent: "center",
        padding: "16px",
      }}
      onMouseDown={(e) => { if (e.target === e.currentTarget) attemptClose(); }}
    >
      <div
        className="_fb_dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="_fb_modal_title"
        style={{
          width: "95%", maxWidth: maxW,
          background: s.bg,
          border: `1px solid ${s.border}`,
          borderRadius: "10px",
          display: "flex", flexDirection: "column",
          maxHeight: "90vh", overflow: "hidden",
          boxShadow: isDark
            ? "0 16px 40px rgba(0,0,0,0.50), 0 1px 0 rgba(255,255,255,0.04) inset"
            : "0 16px 40px rgba(15,23,42,0.12), 0 1px 3px rgba(15,23,42,0.06)",
        }}
      >
        {/* Banda acento */}
        <div style={{
          height: "2px", flexShrink: 0,
          background: danger ? "#DC2626" : ORANGE,
          borderRadius: "10px 10px 0 0",
        }} />

        {/* Header */}
        <div style={{
          padding: "14px 18px 12px",
          borderBottom: `1px solid ${s.border}`,
          display: "flex", alignItems: "flex-start", justifyContent: "space-between",
          gap: "12px", flexShrink: 0,
        }}>
          <div style={{ minWidth: 0, flex: 1 }}>
            <p style={{ margin: 0, fontSize: FS.etiqueta, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.09em", color: danger ? "#DC2626" : ORANGE }}>
              {danger ? "Acción requerida" : "Aviso"}
            </p>
            <h2 id="_fb_modal_title" style={{ margin: "3px 0 0", fontSize: FS.subtitulo, fontWeight: 700, color: s.textMain, letterSpacing: "-0.02em", lineHeight: 1.2 }}>
              {title}
            </h2>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "10px", flexShrink: 0, paddingTop: "2px" }}>
            <LogoModal />
            <button
              onClick={attemptClose}
              aria-label="Cerrar"
              style={{
                width: "26px", height: "26px",
                display: "flex", alignItems: "center", justifyContent: "center",
                background: "transparent", border: `1px solid ${s.border}`,
                borderRadius: "6px", cursor: "pointer", color: s.textFaint,
                transition: "all 0.12s",
              }}
              onMouseEnter={e => { e.currentTarget.style.borderColor = s.textMuted; e.currentTarget.style.color = s.textMain; }}
              onMouseLeave={e => { e.currentTarget.style.borderColor = s.border; e.currentTarget.style.color = s.textFaint; }}
            >
              <X size={12} strokeWidth={2} />
            </button>
          </div>
        </div>

        {/* Body */}
        <div style={{
          padding: "16px 18px", overflowY: "auto", flex: 1,
          fontSize: FS.enfasis, lineHeight: "1.55", color: s.text,
        }}>
          {children}
        </div>

        {/* Footer */}
        {!hideFooter && (
          <div style={{
            display: "flex", alignItems: "center", justifyContent: "flex-end",
            gap: "8px", padding: "10px 18px",
            borderTop: `1px solid ${s.border}`,
            background: s.bgFooter, flexShrink: 0,
          }}>
            <Btn T={T} label={cancelLabel} onClick={attemptClose} disabled={loading} variant="ghost" />
            {onConfirm && (
              <Btn
                T={T}
                label={loading ? "Procesando..." : confirmLabel}
                onClick={onConfirm}
                disabled={loading}
                variant={danger ? "danger" : "primary"}
                icon={loading ? Loader2 : undefined}
              />
            )}
          </div>
        )}
      </div>

      {/* Guardia: cambios sin guardar */}
      {warnDirty && (
        <div style={{
          position: "absolute", inset: 0, zIndex: 10,
          background: "rgba(0,0,0,0.30)",
          display: "flex", alignItems: "center", justifyContent: "center",
          padding: "16px",
        }}>
          <div className="_fb_dialog" style={{
            width: "95%", maxWidth: "340px",
            background: s.bg, border: `1px solid ${s.border}`,
            borderRadius: "10px",
            boxShadow: "0 16px 40px rgba(0,0,0,0.30)",
          }}>
            <div style={{ height: "2px", background: ORANGE, borderRadius: "10px 10px 0 0" }} />
            <div style={{
              display: "flex", alignItems: "flex-start", justifyContent: "space-between",
              padding: "14px 18px 12px", borderBottom: `1px solid ${s.border}`, gap: "12px",
            }}>
              <div style={{ minWidth: 0, flex: 1 }}>
                <p style={{ margin: 0, fontSize: FS.etiqueta, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.09em", color: ORANGE }}>Aviso</p>
                <h3 style={{ margin: "3px 0 0", fontSize: FS.subtitulo, fontWeight: 700, color: s.textMain, lineHeight: 1.2 }}>Cambios sin guardar</h3>
              </div>
              <LogoModal />
            </div>
            <div style={{ padding: "14px 18px", fontSize: FS.enfasis, color: s.textSub, lineHeight: 1.5 }}>
              Si cierras ahora se perderán los cambios realizados.
            </div>
            <div style={{
              display: "flex", justifyContent: "flex-end", gap: "8px",
              padding: "10px 18px", alignItems: "center",
              borderTop: `1px solid ${s.border}`, background: s.bgFooter,
            }}>
              <Btn T={T} label="Seguir editando" onClick={() => setWarnDirty(false)} variant="ghost" />
              <Btn T={T} label="Descartar" onClick={() => { setWarnDirty(false); onClose(); }} variant="danger" />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ================================================================
//  MODAL CONFIRM
// ================================================================
export function ModalConfirm({ T, open, onClose, onConfirm, title, message, loading = false }) {
  const s = tk(T);
  return (
    <Modal
      T={T} open={open} onClose={onClose} onConfirm={onConfirm}
      title={title} confirmLabel="Confirmar" cancelLabel="Cancelar"
      danger loading={loading} size="sm"
    >
      <div style={{ display: "flex", gap: "12px", alignItems: "flex-start" }}>
        <AlertTriangle size={16} style={{ color: "#DC2626", flexShrink: 0, marginTop: "2px" }} />
        <p style={{ margin: 0, fontSize: FS.subtitulo, color: s.textSub, lineHeight: 1.55 }}>
          {message}
        </p>
      </div>
    </Modal>
  );
}

// ================================================================
//  TOAST SYSTEM
// ================================================================
const TOAST_CFG = {
  success: { Icon: CheckCircle2, accent: "#16A34A", bgL: "#F0FDF4", bgD: "#071a0e", textL: "#14532D", textD: "#86EFAC" },
  error:   { Icon: XCircle,      accent: "#DC2626", bgL: "#FEF2F2", bgD: "#2d0a0a", textL: "#7F1D1D", textD: "#FCA5A5" },
  warning: { Icon: AlertTriangle,accent: "#D97706", bgL: "#FFFBEB", bgD: "#1c1200", textL: "#78350F", textD: "#FCD34D" },
  info:    { Icon: Info,          accent: "#2563EB", bgL: "#EFF6FF", bgD: "#0f1f3d", textL: "#1E3A8A", textD: "#93C5FD" },
};

function ToastItem({ toast, onRemove, isDark }) {
  const [out, setOut] = useState(false);
  const timer = useRef(null);

  const dismiss = useCallback(() => {
    setOut(true);
    setTimeout(() => onRemove(toast.id), 150);
  }, [toast.id, onRemove]);

  useEffect(() => {
    if (toast.duration === 0) return;
    timer.current = setTimeout(dismiss, toast.duration ?? 4500);
    return () => clearTimeout(timer.current);
  }, [dismiss, toast.duration]);

  const cfg  = TOAST_CFG[toast.type] ?? TOAST_CFG.info;
  const Icon = cfg.Icon;
  const bg   = isDark ? cfg.bgD : cfg.bgL;
  const tx   = isDark ? cfg.textD : cfg.textL;

  return (
    <div
      className={`_fb_toast ${out ? "_fb_toastOut" : "_fb_toastIn"}`}
      role="alert"
      aria-live="assertive"
      style={{
        display: "flex", alignItems: "flex-start", gap: "10px",
        padding: "10px 12px",
        background: bg,
        border: `1px solid ${cfg.accent}22`,
        borderLeft: `3px solid ${cfg.accent}`,
        borderRadius: "4px",
        minWidth: "260px", maxWidth: "340px",
        pointerEvents: "all",
        boxShadow: "0 2px 8px rgba(0,0,0,0.12)",
      }}
      onMouseEnter={() => clearTimeout(timer.current)}
      onMouseLeave={() => {
        if (toast.duration !== 0)
          timer.current = setTimeout(dismiss, 2000);
      }}
    >
      <Icon size={15} style={{ color: cfg.accent, flexShrink: 0, marginTop: "1px" }} />
      <div style={{ flex: 1, minWidth: 0 }}>
        {toast.title && (
          <p style={{ margin: "0 0 2px 0", fontSize: FS.enfasis, fontWeight: 600, color: tx }}>
            {toast.title}
          </p>
        )}
        <p style={{
          margin: 0, fontSize: FS.enfasis, fontWeight: 400,
          color: tx, lineHeight: 1.45,
          opacity: toast.title ? 0.85 : 1,
        }}>
          {toast.message}
        </p>
      </div>
      <button
        onClick={dismiss}
        aria-label="Cerrar"
        style={{
          width: "28px", height: "28px",
          margin: "-4px -4px -4px 0",
          display: "flex", alignItems: "center", justifyContent: "center",
          background: "transparent", border: "none",
          cursor: "pointer", borderRadius: "4px",
          color: cfg.accent, opacity: 0.5,
          transition: "opacity 0.15s", flexShrink: 0,
        }}
        onMouseEnter={e => e.currentTarget.style.opacity = "1"}
        onMouseLeave={e => e.currentTarget.style.opacity = "0.5"}
      >
        <X size={12} strokeWidth={2} />
      </button>
    </div>
  );
}

export function ToastProvider({ children, T }) {
  const [toasts, setToasts] = useState([]);
  const isDark = T?.isDark ?? false;

  const add = useCallback((type, message, opts = {}) => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    setToasts(p => [...p.slice(-7), { id, type, message, ...opts }]);
    return id;
  }, []);

  const remove = useCallback((id) => setToasts(p => p.filter(t => t.id !== id)), []);

  const api = {
    success: (msg, opts) => add("success", msg, opts),
    error:   (msg, opts) => add("error",   msg, opts),
    warning: (msg, opts) => add("warning", msg, opts),
    info:    (msg, opts) => add("info",    msg, opts),
    dismiss: remove,
  };

  return (
    <ToastCtx.Provider value={api}>
      {children}
      <div
        aria-live="polite"
        className="_fb_toasts"
        style={{
          position: "fixed", top: "16px", right: "16px",
          zIndex: 2000,
          display: "flex", flexDirection: "column", gap: "6px",
          pointerEvents: "none",
        }}
      >
        {toasts.map(t => (
          <ToastItem key={t.id} toast={t} onRemove={remove} isDark={isDark} />
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

// ================================================================
//  TOOLTIP
// ================================================================
export function Tooltip({ T, content, children, position = "top", delay = 350 }) {
  const [vis, setVis] = useState(false);
  const timer = useRef(null);
  const isDark = T?.isDark ?? false;

  if (!content) return children;

  const show = () => { timer.current = setTimeout(() => setVis(true), delay); };
  const hide = () => { clearTimeout(timer.current); setVis(false); };

  const POS = {
    top:    { bottom: "calc(100% + 5px)", left: "50%", transform: "translateX(-50%)" },
    bottom: { top:    "calc(100% + 5px)", left: "50%", transform: "translateX(-50%)" },
    left:   { right:  "calc(100% + 5px)", top:  "50%", transform: "translateY(-50%)" },
    right:  { left:   "calc(100% + 5px)", top:  "50%", transform: "translateY(-50%)" },
  };

  return (
    <span
      style={{ position: "relative", display: "inline-flex" }}
      onMouseEnter={show} onMouseLeave={hide}
      onFocus={show}      onBlur={hide}
    >
      {children}
      {vis && (
        <span
          role="tooltip"
          style={{
            position: "absolute", ...POS[position], zIndex: 3000,
            background: isDark ? "#21283A" : "#1F2937",
            color: "#F9FAFB",
            fontSize: FS.cuerpo, fontWeight: 400, lineHeight: 1.4,
            padding: "4px 8px", borderRadius: "4px",
            whiteSpace: "nowrap", maxWidth: "200px",
            pointerEvents: "none",
            boxShadow: "0 1px 4px rgba(0,0,0,0.25)",
          }}
        >
          {content}
        </span>
      )}
    </span>
  );
}

// ================================================================
//  INLINE ALERT
// ================================================================
/** `accion` opcional: { etiqueta, onClick } muestra un botón (p. ej. "Reintentar"). */
export function InlineAlert({ T, type = "info", message, title, onClose, accion }) {
  const cfg  = TOAST_CFG[type] ?? TOAST_CFG.info;
  const Icon = cfg.Icon;
  const isDark = T?.isDark ?? false;
  const bg   = isDark ? cfg.bgD : cfg.bgL;
  const tx   = isDark ? cfg.textD : cfg.textL;

  return (
    <div
      role="alert"
      style={{
        display: "flex", alignItems: "flex-start", gap: "10px",
        padding: "10px 12px",
        background: bg,
        border: `1px solid ${cfg.accent}22`,
        borderLeft: `3px solid ${cfg.accent}`,
        borderRadius: "4px",
        fontSize: FS.enfasis,
      }}
    >
      <Icon size={15} style={{ color: cfg.accent, flexShrink: 0, marginTop: "1px" }} />
      <div style={{ flex: 1, minWidth: 0 }}>
        {title && (
          <p style={{ margin: "0 0 2px 0", fontWeight: 600, color: tx }}>{title}</p>
        )}
        <p style={{ margin: 0, color: tx, lineHeight: 1.45, opacity: title ? 0.85 : 1 }}>
          {message}
        </p>
      </div>
      {accion && (
        <button
          type="button"
          onClick={accion.onClick}
          style={{
            flexShrink: 0, alignSelf: "center", padding: "5px 12px", borderRadius: "6px",
            border: `1px solid ${cfg.accent}`, background: "transparent", color: tx,
            fontSize: FS.cuerpo, fontWeight: 700, cursor: "pointer",
          }}
        >
          {accion.etiqueta}
        </button>
      )}
      {onClose && (
        <button
          onClick={onClose}
          aria-label="Cerrar"
          style={{
            width: "24px", height: "24px",
            display: "flex", alignItems: "center", justifyContent: "center",
            background: "transparent", border: "none",
            cursor: "pointer", borderRadius: "4px",
            color: cfg.accent, opacity: 0.6,
            transition: "opacity 0.15s", flexShrink: 0,
          }}
          onMouseEnter={e => e.currentTarget.style.opacity = "1"}
          onMouseLeave={e => e.currentTarget.style.opacity = "0.6"}
        >
          <X size={12} strokeWidth={2} />
        </button>
      )}
    </div>
  );
}

/**
 * MenuLateral.jsx — Menú lateral del panel, compartido por administrador y usuario.
 *
 * Cada opción es un enlace real (<a href>): se puede abrir en otra pestaña o con
 * Ctrl+clic, y la página actual se anuncia con aria-current. Un clic normal no
 * recarga la página: llama a onNavigate (que además cierra vistas abiertas).
 *
 * @module client/components/MenuLateral
 * @exports MenuLateral (default)
 */
import { LogOut, X } from "lucide-react";

/** true si el clic es normal (sin Ctrl/Cmd/Shift ni botón central): se navega dentro de la app. */
const clicNormal = (e) => e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;

/**
 * @param {object} props
 * @param {{ icon: any, label: string, path: string, pronto?: boolean }[]} props.nav
 * @param {string} props.inicio  Ruta del logo (dashboard del rol).
 * @param {number} props.activo  Índice de la opción actual.
 */
export default function MenuLateral({ T, nav, inicio, activo, onNavigate, onClose, onLogout }) {
  const ir = (e, path) => {
    if (!clicNormal(e)) return;
    e.preventDefault();
    onNavigate(path);
    onClose?.();
  };
  return (
    <div className="relative flex flex-col h-full" style={{ fontFamily: "var(--font-sans, 'Inter','Segoe UI',sans-serif)" }}>
      <div className="flex flex-col items-center justify-center px-4"
        style={{ borderBottom: `1px solid rgba(255,255,255,0.06)`, paddingTop: "clamp(16px,2.5vh,28px)", paddingBottom: "clamp(14px,2vh,24px)" }}>
        <a href={inicio} onClick={(e) => ir(e, inicio)} aria-label="Ir al inicio del panel">
          <img src="/assets/img/logo.png" alt="Precision HelpDesk"
            className="object-contain"
            style={{ height: "clamp(72px,10vh,110px)", width: "auto", maxWidth: "200px", mixBlendMode: "screen" }} />
        </a>
      </div>
      {onClose && (
        <button type="button" onClick={onClose} aria-label="Cerrar menú" className="absolute top-4 right-4 transition-colors"
          style={{ color: T.sidebarText, background: "none", border: "none", cursor: "pointer" }}
          onMouseEnter={e => e.currentTarget.style.color = "#fff"}
          onMouseLeave={e => e.currentTarget.style.color = T.sidebarText}>
          <X size={17} />
        </button>
      )}
      <p className="px-5 pb-2 font-bold uppercase tracking-[0.18em]"
        style={{ color: "rgba(255,255,255,0.45)", fontSize: "var(--fs-label)", paddingTop: "clamp(8px,1.5vh,20px)" }}>Menú principal</p>
      <div style={{ height: "1px", background: "rgba(255,255,255,0.18)", marginLeft: "20px", marginRight: "20px", marginBottom: "6px" }} />
      <nav aria-label="Menú principal" className="flex flex-col gap-0.5 flex-1 px-3">
        {nav.map((item, i) => {
          const actual = activo === i;
          return (
            <a key={item.path} href={item.path} onClick={(e) => ir(e, item.path)} aria-current={actual ? "page" : undefined}
              className="flex items-center gap-3 px-3 rounded-xl transition-all w-full text-left relative"
              style={{
                background: actual ? `linear-gradient(135deg, ${T.orange}, #d97400)` : "transparent",
                color: actual ? "#fff" : T.sidebarText,
                boxShadow: actual ? `0 4px 12px rgba(244,121,32,0.35)` : "none",
                paddingTop: "clamp(6px,0.9vh,10px)",
                paddingBottom: "clamp(6px,0.9vh,10px)",
                textDecoration: "none",
              }}
              onMouseEnter={e => { if (!actual) { e.currentTarget.style.background = "rgba(255,255,255,0.06)"; e.currentTarget.style.color = "#fff"; } }}
              onMouseLeave={e => { if (!actual) { e.currentTarget.style.background = "transparent"; e.currentTarget.style.color = T.sidebarText; } }}>
              <item.icon size={16} strokeWidth={actual ? 2.5 : 1.8} aria-hidden="true" style={{ flexShrink: 0, width: "var(--icon-nav)", height: "var(--icon-nav)" }} />
              <span style={{ fontSize: "var(--fs-nav)", fontWeight: actual ? 700 : 500, lineHeight: "1.3", flex: 1 }}>{item.label}</span>
              {item.pronto && (
                <span className="text-[calc(9px+var(--fs-boost))] font-black px-1.5 py-0.5 rounded-full flex-shrink-0"
                  style={{ background: "rgba(255,255,255,0.1)", color: "rgba(255,255,255,0.45)", letterSpacing: "0.05em" }}>
                  PRONTO
                </span>
              )}
            </a>
          );
        })}
      </nav>
      <div className="px-3 pb-4 pt-2" style={{ borderTop: `1px solid rgba(255,255,255,0.06)` }}>
        <button type="button" className="flex items-center gap-3 px-3 py-2.5 rounded-xl transition-all w-full"
          style={{ color: T.sidebarText, background: "none", border: "none", cursor: "pointer" }}
          onMouseEnter={e => { e.currentTarget.style.background = "rgba(239,68,68,0.1)"; e.currentTarget.style.color = "#ef4444"; }}
          onMouseLeave={e => { e.currentTarget.style.background = "transparent"; e.currentTarget.style.color = T.sidebarText; }}
          onClick={onLogout}>
          <LogOut size={16} strokeWidth={1.8} aria-hidden="true" style={{ flexShrink: 0 }} />
          <span style={{ fontSize: "var(--fs-nav)", fontWeight: 500 }}>Cerrar sesión</span>
        </button>
      </div>
    </div>
  );
}

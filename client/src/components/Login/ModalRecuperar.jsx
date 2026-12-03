/**
 * ModalRecuperar.jsx — Diálogo de recuperación de contraseña en 3 pasos:
 *   1. correo corporativo  →  2. código de 6 dígitos  →  3. nueva contraseña.
 *
 * Endpoints: POST /api/auth/recuperar, /verificar-codigo, /reset-password.
 *
 * @module client/components/Login/ModalRecuperar
 * @exports ModalRecuperar (default)
 */
import { useState } from "react";
import { apiFetch } from '../../services/api-client.js';
import { COLORS, RADIUS, INPUT_FOCUS, INPUT_BLUR } from '../../utils/design-system.js';
import { EyeIcon, EyeOffIcon } from '../Icons.jsx';
import { emailCorporativoValido } from '../../utils/email.js';
import { evaluarPassword, passwordSeguro } from '../../utils/password.js';
import { FS } from '../../utils/tipografia.js';
import LogoModal from '../LogoModal.jsx';
import AlertaLogin from './AlertaLogin.jsx';
import { MSG_SIN_CONEXION } from './mensajes.js';

const TITULO_ID = "rec-titulo";

/** Botón de mostrar/ocultar contraseña: la etiqueta es fija y el estado va en aria-pressed. */
function BotonMostrar({ mostrando, onAlternar }) {
  return (
    <button type="button" tabIndex={-1} onClick={e => { e.stopPropagation(); onAlternar(); }}
      aria-label="Mostrar contraseña" aria-pressed={mostrando}
      style={{ position: "absolute", right: "8px", top: "50%", transform: "translateY(-50%)", background: "none", border: "none", cursor: "pointer", color: COLORS.silver, padding: 0 }}>
      {mostrando ? <EyeIcon /> : <EyeOffIcon />}
    </button>
  );
}

export default function ModalRecuperar({ onCerrar }) {
  const [paso, setPaso]       = useState(1);
  const [email, setEmail]     = useState("");
  const [codigo, setCodigo]   = useState("");
  const [pass1, setPass1]     = useState("");
  const [pass2, setPass2]     = useState("");
  const [showP1, setShowP1]   = useState(false);
  const [showP2, setShowP2]   = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError]     = useState("");
  const [exito, setExito]     = useState(false);

  // Política de contraseña corporativa (misma que valida el backend)
  const fuerza = evaluarPassword(pass1);

  const inp = {
    background: COLORS.silverBg, border: `1px solid ${COLORS.silver}`,
    borderRadius: RADIUS.input, color: COLORS.dark,
    fontSize: FS.subtitulo, padding: "11px 14px", width: "100%", outline: "none",
  };

  /**
   * Llamada POST del flujo. Devuelve { ok, data }; ante error ya muestra el
   * mensaje (el del servidor o el genérico) y devuelve ok:false.
   */
  const enviar = async (ruta, body, msgGenerico) => {
    try {
      const res  = await apiFetch(ruta, { method: "POST", body });
      const data = await res.json();
      if (!res.ok) { setError(data.error || msgGenerico); return { ok: false, data }; }
      return { ok: true, data };
    } catch {
      setError(MSG_SIN_CONEXION);
      return { ok: false, data: null };
    }
  };

  const handleEmail = async (e) => {
    e.preventDefault(); setError("");
    // Validación local de la política de dominios antes de llamar al servidor
    const errEmail = emailCorporativoValido(email);
    if (errEmail) { setError(errEmail); return; }
    setLoading(true);
    try {
      const r = await enviar("/api/auth/recuperar", { email }, "Error al enviar");
      if (r.ok) setPaso(2);
    } finally { setLoading(false); }
  };

  const handleCodigo = async (e) => {
    e.preventDefault(); setError("");
    if (codigo.trim().length !== 6) { setError("El código debe tener 6 dígitos"); return; }
    setLoading(true);
    try {
      const r = await enviar("/api/auth/verificar-codigo", { email, codigo }, "Código incorrecto");
      if (!r.ok) {
        // Código vencido: se vuelve al correo para pedir uno nuevo
        if (r.data?.error?.includes("expir")) { setPaso(1); setCodigo(""); }
        return;
      }
      setPaso(3);
    } finally { setLoading(false); }
  };

  const handleReset = async (e) => {
    e.preventDefault(); setError("");
    if (pass1 !== pass2) { setError("Las contraseñas no coinciden"); return; }
    const passErr = passwordSeguro(pass1);
    if (passErr) { setError(`La contraseña debe cumplir: ${passErr.toLowerCase()}`); return; }
    setLoading(true);
    try {
      const r = await enviar("/api/auth/reset-password", { email, codigo, password_nueva: pass1 }, "Error al restablecer");
      if (!r.ok) {
        // Código vencido o inválido: se regresa al paso del código
        if (r.data?.error?.includes("Código") || r.data?.error?.includes("expiró")) { setPaso(2); setCodigo(""); }
        return;
      }
      setExito(true);
    } finally { setLoading(false); }
  };

  return (
    <div
      role="presentation"
      style={{
        position: "fixed", inset: 0, zIndex: 1000,
        background: "rgba(0,0,0,0.55)",
        display: "flex", alignItems: "center", justifyContent: "center",
        padding: "16px",
        animation: "dmFade 0.15s ease",
      }}
      onMouseDown={e => { if (e.target === e.currentTarget) onCerrar(); }}
    >
      <style>{`
        @keyframes dmFade  { from{opacity:0} to{opacity:1} }
        @keyframes dmSlide { from{opacity:0;transform:translateY(-5px)} to{opacity:1;transform:translateY(0)} }
      `}</style>

      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={TITULO_ID}
        style={{
          width: "95%", maxWidth: "460px",
          background: "#ffffff",
          border: "1px solid #e8ecf0",
          borderRadius: "10px",
          display: "flex", flexDirection: "column",
          maxHeight: "90vh", overflow: "hidden",
          boxShadow: "0 16px 40px rgba(15,23,42,0.12), 0 1px 3px rgba(15,23,42,0.06)",
          animation: "dmSlide 0.18s ease",
        }}
      >
        {/* Línea acento naranja */}
        <div style={{ height: "2px", flexShrink: 0, background: "#F47920", borderRadius: "10px 10px 0 0" }} />

        {/* Header */}
        <div style={{
          padding: "14px 18px 12px",
          background: "#ffffff",
          borderBottom: "1px solid #e8ecf0",
          display: "flex", alignItems: "center", justifyContent: "space-between",
          gap: "12px", flexShrink: 0,
        }}>
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <h2 id={TITULO_ID} style={{ margin: 0, fontSize: FS.etiqueta, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.09em", color: "#F47920" }}>
              Recuperar contraseña
            </h2>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "10px", flexShrink: 0 }}>
            <LogoModal claro={false} />
            <button
              onClick={onCerrar}
              aria-label="Cerrar"
              style={{
                width: "26px", height: "26px",
                display: "flex", alignItems: "center", justifyContent: "center",
                background: "transparent", border: "1px solid #e8ecf0",
                borderRadius: "6px", cursor: "pointer", color: "#a0aec0", transition: "all 0.12s",
              }}
              onMouseEnter={e => { e.currentTarget.style.borderColor = "#64748b"; e.currentTarget.style.color = "#1a202c"; }}
              onMouseLeave={e => { e.currentTarget.style.borderColor = "#e8ecf0"; e.currentTarget.style.color = "#a0aec0"; }}
            >
              <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true"><path d="M1 1l10 10M11 1L1 11" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/></svg>
            </button>
          </div>
        </div>

        {/* Indicador de pasos */}
        {!exito && (
          <div style={{ padding: "12px 18px 0", display: "flex", alignItems: "center" }}>
            {[1,2,3].map(n => (
              <div key={n} style={{ display: "flex", alignItems: "center", flex: 1 }}>
                <div style={{
                  width: "20px", height: "20px", borderRadius: "50%",
                  display: "flex", alignItems: "center", justifyContent: "center",
                  fontSize: FS.etiqueta, fontWeight: 900, flexShrink: 0,
                  background: paso >= n ? "#F47920" : "#f1f5f9",
                  color: paso >= n ? "#fff" : "#a0aec0",
                }}>{n}</div>
                {n < 3 && <div style={{ flex: 1, height: "1px", margin: "0 4px", background: paso > n ? "#F47920" : "#e8ecf0" }} />}
              </div>
            ))}
          </div>
        )}

        {/* Body */}
        <div style={{ flex: 1, overflowY: "auto", padding: "16px 18px" }}>
          {exito ? (
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "12px", padding: "8px 0" }}>
              <div style={{ width: "44px", height: "44px", borderRadius: "50%", background: "#dcfce7", display: "flex", alignItems: "center", justifyContent: "center" }}>
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="M5 13l4 4L19 7" stroke="#16a34a" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/>
                </svg>
              </div>
              <p style={{ margin: 0, fontSize: FS.enfasis, fontWeight: 700, color: "#1a202c", textAlign: "center" }}>¡Contraseña actualizada!</p>
              <p style={{ margin: 0, fontSize: FS.secundario, color: "#64748b", textAlign: "center" }}>Ya puedes iniciar sesión.</p>
            </div>
          ) : paso === 1 ? (
            <form onSubmit={handleEmail} style={{ display: "flex", flexDirection: "column", gap: 0 }}>
              <p style={{ margin: "0 0 10px", fontSize: FS.secundario, color: "#64748b" }}>Ingresa tu correo y te enviaremos un código.</p>
              <div style={{ display: "grid", gridTemplateColumns: "14px 100px 1fr", alignItems: "center", gap: "10px", padding: "8px 0", borderBottom: "1px solid #f1f5f9" }}>
                <svg width="13" height="13" viewBox="0 0 16 16" fill="none" style={{ marginTop: "1px" }} aria-hidden="true">
                  <rect x="1" y="3" width="14" height="10" rx="2" stroke="#c0c9d6" strokeWidth="1.5"/>
                  <path d="M1 5.5l7 4.5 7-4.5" stroke="#c0c9d6" strokeWidth="1.5" strokeLinecap="round"/>
                </svg>
                <label htmlFor="rec-email" style={{ fontSize: FS.etiqueta, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.06em", color: "#a0aec0" }}>Correo</label>
                <input id="rec-email" type="email" required value={email} onChange={e => { setEmail(e.target.value); setError(""); }}
                  placeholder="usuario@dominio.com.mx"
                  style={{ ...inp, fontSize: FS.subtitulo }}
                  onFocus={e => e.target.style.borderColor = "#F47920"}
                  onBlur={e => e.target.style.borderColor = COLORS.silver} />
              </div>
              {error && <AlertaLogin>{error}</AlertaLogin>}
            </form>
          ) : paso === 2 ? (
            <form onSubmit={handleCodigo} style={{ display: "flex", flexDirection: "column", gap: 0 }}>
              <p style={{ margin: "0 0 10px", fontSize: FS.secundario, color: "#64748b" }}>
                Revisa <strong style={{ color: "#1a202c" }}>{email}</strong> e ingresa el código de 6 dígitos.
              </p>
              <div style={{ display: "grid", gridTemplateColumns: "14px 120px 1fr", alignItems: "baseline", gap: "10px", padding: "8px 0", borderBottom: "1px solid #f1f5f9" }}>
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#c0c9d6" strokeWidth="2" style={{ marginTop: "1px" }} aria-hidden="true">
                  <rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>
                </svg>
                <label htmlFor="rec-codigo" style={{ fontSize: FS.etiqueta, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.06em", color: "#a0aec0" }}>Código</label>
                <input id="rec-codigo" type="text" required inputMode="numeric" maxLength={6} value={codigo}
                  onChange={e => { setCodigo(e.target.value.replace(/\D/g, "").slice(0, 6)); setError(""); }}
                  onPaste={e => { e.preventDefault(); setCodigo(e.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6)); }}
                  placeholder="000000"
                  style={{ ...inp, fontSize: "calc(20px + var(--fs-boost))", fontWeight: 900, letterSpacing: "0.3em", textAlign: "center" }}
                  onFocus={e => e.target.style.borderColor = "#F47920"}
                  onBlur={e => e.target.style.borderColor = COLORS.silver} />
              </div>
              {error && <AlertaLogin>{error}</AlertaLogin>}
            </form>
          ) : (
            <form onSubmit={handleReset} style={{ display: "flex", flexDirection: "column", gap: "0" }}>
              <p style={{ color: COLORS.textMuted, fontSize: FS.secundario, marginBottom: "10px" }}>Elige una nueva contraseña.</p>

              {/* Nueva contraseña */}
              <div style={{ display: "grid", gridTemplateColumns: "14px 110px 1fr", alignItems: "center", gap: "8px", padding: "8px 0", borderBottom: "1px solid #f1f5f9" }}>
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#c0c9d6" strokeWidth="2" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
                <label htmlFor="rec-p1" style={{ fontSize: FS.etiqueta, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.06em", color: "#a0aec0" }}>Nueva</label>
                <div style={{ position: "relative" }}>
                  <input id="rec-p1" type={showP1 ? "text" : "password"} required value={pass1}
                    onChange={e => setPass1(e.target.value)}
                    placeholder="Mínimo 8 caracteres"
                    aria-describedby="fuerza-pass"
                    autoComplete="new-password"
                    className="[&::-ms-reveal]:hidden [&::-ms-clear]:hidden"
                    style={{ ...inp, paddingRight: "34px" }}
                    onFocus={INPUT_FOCUS} onBlur={INPUT_BLUR} />
                  <BotonMostrar mostrando={showP1} onAlternar={() => setShowP1(v => !v)} />
                </div>
              </div>

              {/* Barra de fortaleza + reglas de la política */}
              {pass1.length > 0 && (
                <div id="fuerza-pass" style={{ padding: "6px 0 8px", borderBottom: "1px solid #f1f5f9" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "5px" }}>
                    <div style={{ flex: 1, height: "4px", borderRadius: "99px", overflow: "hidden", background: COLORS.silverLight }}>
                      <div style={{ height: "100%", borderRadius: "99px", transition: "all 0.3s", width: `${fuerza.pct}%`, background: fuerza.color }} />
                    </div>
                    <span style={{ fontSize: FS.etiqueta, fontWeight: 700, textAlign: "right", color: fuerza.color }}>{fuerza.etiqueta}</span>
                  </div>
                  <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gridTemplateColumns: "1fr 1fr", gap: "2px 8px" }}>
                    {fuerza.reglas.map(r => (
                      <li key={r.id} style={{ display: "flex", alignItems: "center", gap: "4px", fontSize: FS.etiqueta, color: r.ok ? "#16a34a" : "#9ca3af" }}>
                        {r.ok
                          ? <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>
                          : <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" aria-hidden="true"><line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/></svg>}
                        {r.texto}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Confirmar contraseña */}
              <div style={{ display: "grid", gridTemplateColumns: "14px 110px 1fr", alignItems: "center", gap: "8px", padding: "8px 0", borderBottom: "1px solid #f1f5f9" }}>
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#c0c9d6" strokeWidth="2" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>
                <label htmlFor="rec-p2" style={{ fontSize: FS.etiqueta, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.06em", color: "#a0aec0" }}>Confirmar</label>
                <div style={{ position: "relative" }}>
                  <input id="rec-p2" type={showP2 ? "text" : "password"} required value={pass2}
                    onChange={e => setPass2(e.target.value)}
                    placeholder="Mínimo 8 caracteres"
                    autoComplete="new-password"
                    className="[&::-ms-reveal]:hidden [&::-ms-clear]:hidden"
                    style={{ ...inp, paddingRight: "34px" }}
                    onFocus={INPUT_FOCUS} onBlur={INPUT_BLUR} />
                  <BotonMostrar mostrando={showP2} onAlternar={() => setShowP2(v => !v)} />
                </div>
              </div>

              {error && <AlertaLogin>{error}</AlertaLogin>}
            </form>
          )}
        </div>

        {/* Footer */}
        <div style={{
          padding: "10px 18px",
          borderTop: "1px solid #e8ecf0",
          background: "#f8fafc",
          display: "flex",
          justifyContent: exito ? "center" : paso === 2 ? "space-between" : "flex-end",
          alignItems: "center",
          gap: "8px",
          flexShrink: 0,
        }}>
          {exito ? (
            <button
              onClick={onCerrar}
              style={{ padding: "6px 18px", borderRadius: "6px", fontSize: FS.cuerpo, fontWeight: 600, background: `linear-gradient(135deg,${COLORS.orange},${COLORS.orangeDark})`, border: "none", color: "#fff", cursor: "pointer", boxShadow: "0 2px 10px rgba(244,121,32,0.35)" }}
              onMouseEnter={e => e.currentTarget.style.filter = "brightness(1.1)"}
              onMouseLeave={e => e.currentTarget.style.filter = ""}>
              Ir al inicio de sesión
            </button>
          ) : (
            <>
              {paso === 2 && (
                <button type="button" onClick={() => { setPaso(1); setError(""); setCodigo(""); }}
                  style={{ padding: "6px 14px", borderRadius: "6px", fontSize: FS.secundario, fontWeight: 600, background: "transparent", border: "1px solid #e8ecf0", color: "#64748b", cursor: "pointer", transition: "all 0.12s" }}
                  onMouseEnter={e => { e.currentTarget.style.borderColor = "#64748b"; e.currentTarget.style.color = "#1a202c"; }}
                  onMouseLeave={e => { e.currentTarget.style.borderColor = "#e8ecf0"; e.currentTarget.style.color = "#64748b"; }}>
                  Cambiar correo
                </button>
              )}
              <button
                onClick={paso === 1 ? handleEmail : paso === 2 ? handleCodigo : handleReset}
                disabled={loading || (paso === 2 && codigo.length !== 6)}
                style={{ padding: "6px 18px", borderRadius: "6px", fontSize: FS.cuerpo, fontWeight: 600, background: `linear-gradient(135deg,${COLORS.orange},${COLORS.orangeDark})`, border: "none", color: "#fff", cursor: (loading || (paso === 2 && codigo.length !== 6)) ? "not-allowed" : "pointer", opacity: (loading || (paso === 2 && codigo.length !== 6)) ? 0.6 : 1, boxShadow: "0 2px 10px rgba(244,121,32,0.35)", transition: "all 0.12s" }}
                onMouseEnter={e => { if (!loading) e.currentTarget.style.filter = "brightness(1.1)"; }}
                onMouseLeave={e => e.currentTarget.style.filter = ""}>
                {loading ? "Cargando..."
                  : paso === 1 ? "Enviar código"
                  : paso === 2 ? "Verificar código"
                  : "Guardar contraseña"}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

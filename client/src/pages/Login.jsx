/**
 * Login.jsx
 *
 * Pantalla de inicio de sesión: correo y contraseña, inicio con Zoho y
 * recuperación de contraseña (components/Login/ModalRecuperar.jsx).
 *
 * Export default: Login
 * Props: onLogin(usuario, id_acceso, token).
 * Endpoints: POST /api/auth/login; GET /api/auth/zoho/login.
 *
 * Los contadores (bloqueo y espera entre intentos) están en
 * components/Login/useBloqueoLogin.js; el tema claro en useTemaClaro.js.
 *
 * @module client/pages/Login
 * @requires ../components/Login/*
 * @exports Login (default)
 */
import { useState, useCallback, useEffect } from "react";
import API_BASE, { apiFetch } from '../services/api-client.js';
import { COLORS, BG_IMAGE, INPUT_FOCUS, INPUT_BLUR } from '../utils/design-system.js';
import { EyeIcon, EyeOffIcon } from '../components/Icons.jsx';
import { emailCorporativoValido } from '../utils/email.js';
import ModalRecuperar from '../components/Login/ModalRecuperar.jsx';
import PantallaEntrada from '../components/Login/PantallaEntrada.jsx';
import { useBloqueoLogin, useCooldown } from '../components/Login/useBloqueoLogin.js';
import useTemaClaro from '../components/Login/useTemaClaro.js';
import { BLOQUEO_SEG, MAX_INTENTOS, MSG_SIN_CONEXION } from '../components/Login/mensajes.js';

// Escala del login: próxima a la del resto del sistema (utils/tipografia.js), con el título algo mayor.
const LFS = Object.freeze({
  etiqueta:   "calc(9px + var(--fs-boost))",
  secundario: "calc(10px + var(--fs-boost))",
  cuerpo:     "calc(12px + var(--fs-boost))",
  enfasis:    "calc(13px + var(--fs-boost))",
  subtitulo:  "calc(14px + var(--fs-boost))",
  titulo:     "calc(20px + var(--fs-boost))",
});

// Solo se aceptan correos corporativos de los dominios permitidos
const emailValido = v => emailCorporativoValido(v) === null;

/** Espera tras un intento fallido: 2s, 4s, 8s… hasta 16s. */
const esperaTras = (intento) => Math.min(2 ** intento, 16);

export default function Login({ onLogin }) {
  useTemaClaro();

  const [email, setEmail]               = useState("");
  const [password, setPassword]         = useState("");
  const [showPwd, setShowPwd]           = useState(false);
  const [error, setError]               = useState("");
  const [inactivo, setInactivo]         = useState(false);
  const [loading, setLoading]           = useState(false);
  const [entrando, setEntrando]         = useState(false);
  const [modalRec, setModalRec]         = useState(false);
  const [emailTouched, setEmailTouched] = useState(false);
  const [intentos, setIntentos]         = useState(0);
  const [shakeCard, setShakeCard]       = useState(false);

  const bloqueo  = useBloqueoLogin();
  const cooldown = useCooldown();
  const bloqueado = bloqueo.segundos;

  const emailOk   = emailValido(email);
  const canSubmit = emailOk && password.length >= 8 && !loading && bloqueado === 0 && cooldown.segundos === 0;

  const triggerShake = useCallback(() => {
    setShakeCard(true);
    setTimeout(() => setShakeCard(false), 600);
  }, []);

  // Sesión cerrada por inactividad (ver utils/inactividad.js): se avisa una vez.
  useEffect(() => {
    try {
      if (sessionStorage.getItem("motivo_salida") === "inactividad") {
        sessionStorage.removeItem("motivo_salida");
        setError("Tu sesión se cerró por inactividad. Vuelve a iniciar sesión.");
      }
    } catch { /* sin storage */ }
  }, []);

  // Error devuelto por el backend tras un callback de Zoho fallido
  // (?zoho_error=...): se muestra y se quita de la URL.
  useEffect(() => {
    try {
      const q = new URLSearchParams(window.location.search);
      const zohoErr = q.get("zoho_error");
      if (zohoErr) {
        setError(zohoErr);
        triggerShake();
        q.delete("zoho_error");
        const resto = q.toString();
        window.history.replaceState(null, "", window.location.pathname + (resto ? `?${resto}` : ""));
      }
    } catch { /* URL inválida, ignorar */ }
  }, [triggerShake]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!canSubmit) return;
    setError(""); setInactivo(false); setLoading(true);
    try {
      const res  = await apiFetch("/api/auth/login", { method: "POST", body: { email, password } });
      const data = await res.json();
      if (!res.ok) {
        setPassword("");
        triggerShake();
        if (res.status === 403) { setInactivo(true); return; }
        // 429: el servidor agotó sus intentos; retry_after indica cuánto esperar.
        if (res.status === 429) {
          const seg = Number(data.retry_after) > 0 ? Number(data.retry_after) : BLOQUEO_SEG;
          bloqueo.iniciar(seg);
          setError(data.error || `Demasiados intentos. Espera ${seg} segundos.`);
          return;
        }
        const nuevosIntentos = intentos + 1;
        setIntentos(nuevosIntentos);
        if (nuevosIntentos >= MAX_INTENTOS) {
          bloqueo.iniciar();
          setIntentos(0);
          setError(`Demasiados intentos. Espera ${BLOQUEO_SEG} segundos.`);
        } else {
          setError(data.error || "Credenciales incorrectas");
          cooldown.iniciar(esperaTras(nuevosIntentos));
        }
        return;
      }
      setEntrando(true);
      setIntentos(0);
      if (navigator.vibrate) navigator.vibrate(50);
      setTimeout(() => { setEntrando(false); onLogin(data.usuario, data.id_acceso); }, 1500);
    } catch {
      setError(MSG_SIN_CONEXION);
      triggerShake();
      cooldown.iniciar(esperaTras(intentos + 1));
    } finally {
      setLoading(false);
    }
  };

  if (entrando) return <PantallaEntrada />;

  const inputEmailBorder = emailTouched
    ? (emailOk ? "#16a34a" : "#ef4444")
    : COLORS.silver;

  // Campo de contraseña: describe la ayuda y, si hay error, también el error.
  const describedPwd = ["pwd-hint", error ? "login-error" : null].filter(Boolean).join(" ");

  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap');
        @media (max-height: 500px) and (orientation: landscape) {
          .login-card-header { padding: 8px 16px !important; }
          .login-card-body   { padding: 8px 16px 12px !important; }
          .login-logo        { height: 22px !important; }
          .login-title-gap   { margin-bottom: 6px !important; }
          .login-form-gap    { gap: 6px !important; }
          .login-input       { padding: 6px 8px 6px 28px !important; font-size: calc(11px + var(--fs-boost)) !important; }
          .login-btn         { padding: 7px 14px !important; font-size: calc(11px + var(--fs-boost)) !important; }
          .login-forgot      { margin-top: 0 !important; }
        }
        @media (max-width: 480px) {
          .login-tarjeta    { max-width: min(330px, 86vw) !important; border-radius: 14px !important; }
          .login-titulo     { font-size: calc(17px + var(--fs-boost)) !important; }
          .login-subtitulo  { font-size: calc(12px + var(--fs-boost)) !important; }
          .login-etiqueta   { font-size: calc(9px + var(--fs-boost)) !important; }
          .login-label      { font-size: calc(10px + var(--fs-boost)) !important; }
          .login-ayuda      { font-size: calc(10px + var(--fs-boost)) !important; }
          .login-enlace     { font-size: calc(12px + var(--fs-boost)) !important; }
          .login-zoho       { font-size: calc(12px + var(--fs-boost)) !important; padding: 10px 12px !important; }
          .login-card-header { padding: 10px 12px !important; }
          .login-card-body   { padding: 14px 14px 12px !important; }
          .login-title-gap   { margin-bottom: 12px !important; }
          .login-form-gap    { gap: 10px !important; }
          .login-logo        { height: 30px !important; }
          .login-input       { padding: 9px 9px 9px 30px !important; font-size: calc(12px + var(--fs-boost)) !important; }
          .login-btn         { padding: 10px 12px !important; font-size: calc(13px + var(--fs-boost)) !important; }
          .login-forgot      { margin-top: 0 !important; }
        }
        @keyframes fade-in-card  { from{opacity:0;transform:translateY(12px)} to{opacity:1;transform:translateY(0)} }
        @keyframes shake-card    { 0%,100%{transform:translateX(0)} 20%{transform:translateX(-6px)} 40%{transform:translateX(6px)} 60%{transform:translateX(-4px)} 80%{transform:translateX(4px)} }
        .login-card-wrap  { animation: fade-in-card 0.4s ease-out both; }
        .login-card-shake { animation: shake-card 0.5s ease-out both; }
      `}</style>

      <div className="fixed inset-0 overflow-y-auto overflow-x-hidden"
        style={{ fontFamily: "'Inter','Segoe UI',sans-serif" }}>

        {modalRec && <ModalRecuperar onCerrar={() => setModalRec(false)} />}

        {/* Fondo */}
        <div className="fixed inset-0 -z-10" style={BG_IMAGE} />
        <div className="fixed inset-0 -z-10" style={{ background: "rgba(10,10,10,0.48)" }} />

        <div className="min-h-screen flex items-start justify-center px-4 pt-[10vh] pb-6 sm:items-center sm:px-6 sm:pt-6 lg:justify-end lg:pr-[5vw]">

          <div className={`login-tarjeta w-full relative ${shakeCard ? "login-card-shake" : "login-card-wrap"}`}
            style={{
              maxWidth: "min(440px, 92vw)",
              // className login-tarjeta: en móvil ocupa casi todo el ancho.
              background: "linear-gradient(180deg, #ffffff 0%, #f8fafc 100%)",
              borderRadius: "16px",
              boxShadow: "0 24px 64px rgba(0,0,0,0.55), 0 0 0 1px rgba(255,255,255,0.08)",
              overflow: "hidden",
              borderLeft: `3px solid ${COLORS.orange}`,
            }}>

            {/* Cabecera institucional */}
            <div className="login-card-header flex items-center gap-3"
              style={{
                padding: "16px 24px",
                borderBottom: "1px solid #E2E8F0",
                background: "#F8FAFC",
              }}>
              <img src="/assets/img/log.png" alt="Precision HelpDesk"
                className="login-logo object-contain flex-shrink-0"
                style={{ height: "clamp(40px, 7vw, 52px)", maxWidth: "170px" }} />
              <div style={{ borderLeft: "1px solid #E2E8F0", paddingLeft: "12px" }}>
                <p className="login-etiqueta" style={{ fontSize: LFS.etiqueta, fontWeight: 600, letterSpacing: "0.08em", textTransform: "uppercase", color: "#475569", lineHeight: 1 }}>Sistema Interno</p>
                <p className="login-etiqueta" style={{ fontSize: LFS.etiqueta, fontWeight: 400, color: "#64748B", marginTop: "3px", lineHeight: 1 }}>HelpDesk · Soporte Técnico</p>
              </div>
            </div>

            {/* Cuerpo del formulario */}
            <div className="login-card-body" style={{ padding: "24px 24px 20px" }}>

              {/* Título */}
              <div className="login-title-gap" style={{ marginBottom: "20px" }}>
                <h1 className="login-titulo" style={{ color: "#0F172A", fontSize: LFS.titulo, fontWeight: 700, lineHeight: 1.2, letterSpacing: "-0.02em" }}>
                  Iniciar sesión
                </h1>
                <p className="login-subtitulo" style={{ color: "#64748B", fontSize: LFS.cuerpo, marginTop: "4px", fontWeight: 400, letterSpacing: "0.01em" }}>
                  Ingresa tus credenciales corporativas
                </p>
              </div>

              <form onSubmit={handleSubmit} className="login-form-gap flex flex-col" style={{ gap: "14px" }}
                aria-label="Formulario de inicio de sesión">

                {/* Email */}
                <div>
                  <label htmlFor="login-email" className="block login-label"
                    style={{ color: "#475569", fontSize: LFS.secundario, fontWeight: 600, letterSpacing: "0.07em", textTransform: "uppercase", marginBottom: "6px" }}>
                    Correo electrónico
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                      style={{ color: emailTouched && emailOk ? "#16a34a" : COLORS.silver }}>
                      <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                        <rect x="1" y="3" width="14" height="10" rx="2" stroke="currentColor" strokeWidth="1.5"/>
                        <path d="M1 5.5l7 4.5 7-4.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
                      </svg>
                    </span>
                    <input
                      id="login-email"
                      type="email"
                      placeholder="Tu correo"
                      value={email}
                      onChange={(e) => { setEmail(e.target.value); setError(""); }}
                      onBlur={() => setEmailTouched(true)}
                      required
                      autoComplete="email"
                      aria-describedby={emailTouched && !emailOk ? "email-error" : undefined}
                      aria-invalid={emailTouched && !emailOk}
                      onFocus={INPUT_FOCUS}
                      className="login-input w-full focus:outline-none transition-shadow"
                      style={{
                        background: "#F8FAFC",
                        border: `1px solid ${inputEmailBorder}`,
                        borderRadius: "4px",
                        color: "#0F172A",
                        fontSize: LFS.enfasis,
                        padding: "8px 12px 8px 30px",
                        transition: "border-color .2s",
                      }}
                    />
                    {/* Ícono check / error en tiempo real */}
                    {emailTouched && (
                      <span className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true">
                        {emailOk
                          ? <svg width="13" height="13" viewBox="0 0 14 14" fill="none"><path d="M2 7l3.5 3.5 6.5-7" stroke="#16a34a" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>
                          : <svg width="13" height="13" viewBox="0 0 14 14" fill="none"><circle cx="7" cy="7" r="6" stroke="#ef4444" strokeWidth="1.5"/><path d="M7 4v3.5M7 9.5v.5" stroke="#ef4444" strokeWidth="1.5" strokeLinecap="round"/></svg>
                        }
                      </span>
                    )}
                  </div>
                  {emailTouched && !emailOk && email.length > 0 && (
                    <p id="email-error" role="alert" style={{ color: "#ef4444", fontSize: LFS.secundario, marginTop: "4px" }}>
                      {emailCorporativoValido(email)}
                    </p>
                  )}
                </div>

                {/* Contraseña */}
                <div>
                  <label htmlFor="login-password" className="block login-label"
                    style={{ color: "#475569", fontSize: LFS.secundario, fontWeight: 600, letterSpacing: "0.07em", textTransform: "uppercase", marginBottom: "6px" }}>
                    Contraseña
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: COLORS.silver }} aria-hidden="true">
                      <svg width="13" height="13" viewBox="0 0 16 16" fill="none">
                        <rect x="4" y="7" width="8" height="7" rx="1.5" stroke="currentColor" strokeWidth="1.5"/>
                        <path d="M5.5 7V5a2.5 2.5 0 015 0v2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
                      </svg>
                    </span>
                    <input
                      id="login-password"
                      type={showPwd ? "text" : "password"}
                      placeholder="••••••••••"
                      value={password}
                      onChange={(e) => { setPassword(e.target.value); setError(""); }}
                      required
                      autoComplete="current-password"
                      aria-describedby={describedPwd}
                      onFocus={INPUT_FOCUS} onBlur={INPUT_BLUR}
                      className="login-input w-full focus:outline-none transition-shadow [&::-ms-reveal]:hidden [&::-ms-clear]:hidden"
                      style={{
                        background: "#F8FAFC",
                        border: "1px solid #CBD5E1",
                        borderRadius: "4px",
                        color: "#0F172A",
                        fontSize: LFS.enfasis,
                        padding: "8px 36px 8px 30px",
                      }}
                    />
                    <button
                      type="button" tabIndex={-1}
                      onClick={() => setShowPwd(v => !v)}
                      aria-label="Mostrar contraseña"
                      aria-pressed={showPwd}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 transition-colors"
                      style={{ color: COLORS.silver }}
                      onMouseEnter={e => e.currentTarget.style.color = COLORS.orange}
                      onMouseLeave={e => e.currentTarget.style.color = COLORS.silver}>
                      {showPwd ? <EyeIcon /> : <EyeOffIcon />}
                    </button>
                  </div>
                  <p id="pwd-hint" className="login-ayuda" style={{ color: "#64748B", fontSize: LFS.secundario, marginTop: "4px", textAlign: "right" }}>
                    Mínimo 8 caracteres
                  </p>
                </div>

                {/* Olvidé contraseña */}
                <div className="login-forgot flex justify-between items-center" style={{ marginTop: "-6px" }}>
                  <span className="login-ayuda" style={{ fontSize: LFS.secundario, color: "#64748B" }}>
                    {MAX_INTENTOS - intentos < MAX_INTENTOS && intentos > 0 && intentos < MAX_INTENTOS && !error
                      ? `${MAX_INTENTOS - intentos} intento${MAX_INTENTOS - intentos !== 1 ? "s" : ""} restante${MAX_INTENTOS - intentos !== 1 ? "s" : ""}`
                      : ""}
                  </span>
                  <button type="button" onClick={() => setModalRec(true)}
                    className="login-enlace hover:underline"
                    style={{ color: COLORS.orange, fontSize: LFS.cuerpo, fontWeight: 500 }}>
                    ¿Olvidaste tu contraseña?
                  </button>
                </div>

                {/* Error */}
                {error && (
                  <div key={error} id="login-error" role="alert"
                    className="rounded-lg px-2.5 py-1.5 text-[calc(10px+var(--fs-boost))] font-semibold flex items-center gap-1.5"
                    style={{ background: "#fee2e2", color: "#dc2626", border: "1px solid #fca5a5" }}>
                    <svg width="12" height="12" viewBox="0 0 14 14" fill="none" aria-hidden="true">
                      <circle cx="7" cy="7" r="6" stroke="#dc2626" strokeWidth="1.5"/>
                      <path d="M7 4v3.5M7 9.5v.5" stroke="#dc2626" strokeWidth="1.5" strokeLinecap="round"/>
                    </svg>
                    {error}
                    {/* Contador de bloqueo */}
                    {bloqueado > 0 && (
                      <span className="ml-auto font-black tabular-nums" style={{ color: "#dc2626" }}>
                        {bloqueado}s
                      </span>
                    )}
                  </div>
                )}

                {/* Cuenta inactiva */}
                {inactivo && (
                  <div role="alert" className="rounded-lg px-2.5 py-2 flex flex-col gap-0.5"
                    style={{ background: "#fefce8", border: "1px solid #fde047" }}>
                    <p className="text-[calc(10px+var(--fs-boost))] font-black" style={{ color: "#854d0e" }}>Cuenta desactivada</p>
                    <p className="text-[calc(9px+var(--fs-boost))]" style={{ color: "#a16207" }}>
                      Contacta al administrador para reactivarla.
                    </p>
                  </div>
                )}

                {/* Botón */}
                <button
                  type="submit"
                  disabled={!canSubmit}
                  aria-busy={loading}
                  className="login-btn w-full font-semibold tracking-wide text-white transition-all"
                  style={{
                    background: canSubmit ? COLORS.orange : "#CBD5E1",
                    borderRadius: "4px",
                    boxShadow: canSubmit ? `0 2px 8px rgba(244,121,32,0.35)` : "none",
                    fontSize: LFS.enfasis,
                    padding: "9px 16px",
                    letterSpacing: "0.01em",
                    cursor: canSubmit ? "pointer" : "not-allowed",
                    opacity: canSubmit ? 1 : 0.60,
                    color: canSubmit ? "#fff" : "#94A3B8",
                    marginTop: "4px",
                  }}>
                  {loading ? "Verificando credenciales..." : bloqueado > 0 ? `Acceso bloqueado · ${bloqueado}s` : cooldown.segundos > 0 ? `Espera ${cooldown.segundos}s antes de reintentar` : (
                    <span className="flex items-center justify-center gap-2">
                      Iniciar sesión
                      <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                        <path d="M3 8h10M9 4l4 4-4 4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                      </svg>
                    </span>
                  )}
                </button>
              </form>

              {/* Divisor "o continúa con" */}
              <div style={{ display: "flex", alignItems: "center", gap: "10px", marginTop: "16px" }}>
                <div style={{ flex: 1, height: "1px", background: "#E2E8F0" }} />
                <span className="login-etiqueta" style={{ color: "#64748B", fontSize: LFS.etiqueta, fontWeight: 600, letterSpacing: "0.06em", textTransform: "uppercase" }}>
                  o continúa con
                </span>
                <div style={{ flex: 1, height: "1px", background: "#E2E8F0" }} />
              </div>

              {/* Login con Zoho — flujo server-based: el backend redirige a Zoho */}
              <button
                type="button"
                onClick={() => { window.location.href = `${API_BASE}/api/auth/zoho/login`; }}
                aria-label="Iniciar sesión con Zoho"
                className="login-zoho"
                style={{
                  marginTop: "4px",
                  width: "100%",
                  display: "flex", alignItems: "center", justifyContent: "center", gap: "8px",
                  padding: "9px 16px",
                  borderRadius: "4px",
                  border: "1px solid #CBD5E1",
                  background: "#fff",
                  color: "#0F172A",
                  fontSize: LFS.enfasis, fontWeight: 600,
                  cursor: "pointer",
                  transition: "all 0.15s",
                }}
                onMouseEnter={e => { e.currentTarget.style.background = "#F8FAFC"; e.currentTarget.style.borderColor = "#E04E39"; }}
                onMouseLeave={e => { e.currentTarget.style.background = "#fff"; e.currentTarget.style.borderColor = "#CBD5E1"; }}
              >
                Iniciar sesión con
                <img
                  src="/assets/img/zoho-logo.svg"
                  alt="Zoho"
                  style={{ height: "16px", width: "auto", flexShrink: 0 }}
                />
              </button>

              {/* Pie */}
              <div style={{ borderTop: "1px solid #E2E8F0", marginTop: "16px", paddingTop: "12px", display: "flex", alignItems: "center", justifyContent: "center" }}>
                <p className="select-none login-ayuda" style={{ color: "#64748B", fontSize: LFS.etiqueta, fontWeight: 400 }}>
                  © 2026 Precision HelpDesk
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

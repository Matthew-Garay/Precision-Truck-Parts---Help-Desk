/**
 * AlertaLogin.jsx — Mensaje de error del diálogo de recuperación de contraseña.
 * Reemplaza tres bloques idénticos de marcado y estilos. Mantiene role="alert"
 * para que los lectores de pantalla anuncien el error.
 *
 * Props:
 *   id       — id del nodo (para aria-describedby en los campos)
 *   children — texto del error
 *
 * @module client/components/Login/AlertaLogin
 * @exports AlertaLogin (default)
 */
import { FS } from '../../utils/tipografia.js';

export default function AlertaLogin({ id, children }) {
  return (
    <div id={id} role="alert" style={{
      marginTop: "10px", padding: "7px 10px", borderRadius: "7px", fontSize: FS.secundario, fontWeight: 600,
      display: "flex", alignItems: "center", gap: "6px",
      background: "#fee2e2", color: "#dc2626", border: "1px solid rgba(220,38,38,0.3)",
    }}>
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
        <circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>
      </svg>
      {children}
    </div>
  );
}

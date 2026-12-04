/**
 * FotoPerfil.jsx — Foto de perfil del empleado (desde Zoho) con ampliación.
 *
 * Muestra la foto en un círculo. Si no carga, muestra las iniciales (o el
 * icono de respaldo). Al presionarla se abre a tamaño grande; se cierra con
 * clic fuera, con el botón o con Escape.
 *
 * @module client/components/FotoPerfil
 * @exports FotoPerfil (default)
 */
import { useEffect, useState } from "react";
import { X } from "lucide-react";

// Marco cuadrado redondeado: así la foto completa cabe sin cortar las esquinas.
const RADIO = "50%";
// La imagen ocupa el 70 % del diámetro: un cuadro entra completo dentro del círculo.
const ESCALA_FOTO = "70%";

export default function FotoPerfil({ src, nombre = "", size = 40, borde = "#fff", fondo = "#f1f5f9", colorTexto = "#64748B", ampliable = true, children }) {
  const [fallo, setFallo]     = useState(false);
  const [ampliada, setAmpliada] = useState(false);

  useEffect(() => {
    if (!ampliada) return;
    const k = (e) => { if (e.key === "Escape") setAmpliada(false); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [ampliada]);

  const iniciales = (nombre || "").split(" ").filter(Boolean).slice(0, 2).map(p => p[0]?.toUpperCase() || "").join("");
  const hayFoto = Boolean(src) && !fallo;

  const contenido = hayFoto
    ? <img src={src} alt={nombre ? `Foto de ${nombre}` : "Foto de perfil"} onError={() => setFallo(true)}
        style={{ width: ESCALA_FOTO, height: ESCALA_FOTO, objectFit: "contain", display: "block" }} />
    : (children ?? <span style={{ fontSize: size * 0.36, fontWeight: 800, color: colorTexto, letterSpacing: "-0.02em" }}>{iniciales || "?"}</span>);

  const clic = hayFoto && ampliable ? (e) => { e?.stopPropagation(); setAmpliada(true); } : undefined;

  return (
    <>
      <div
        role={clic ? "button" : undefined}
        tabIndex={clic ? 0 : undefined}
        aria-label={clic ? "Ampliar foto" : undefined}
        onClick={clic}
        onKeyDown={clic ? (e) => { if (e.key === "Enter") clic(e); } : undefined}
        style={{
          width: size, height: size, borderRadius: RADIO, overflow: "hidden", flexShrink: 0,
          background: hayFoto ? "#ffffff" : fondo, border: `2px solid ${borde}`,
          display: "flex", alignItems: "center", justifyContent: "center",
          cursor: clic ? "zoom-in" : "default",
        }}>
        {contenido}
      </div>

      {ampliada && hayFoto && (
        <div onMouseDown={(e) => { if (e.target === e.currentTarget) setAmpliada(false); }}
          role="dialog" aria-modal="true" aria-label={nombre ? `Foto de ${nombre}` : "Foto de perfil"}
          style={{ position: "fixed", inset: 0, zIndex: 1200, background: "rgba(0,0,0,0.72)", display: "flex", alignItems: "center", justifyContent: "center", padding: 24 }}>
          <div style={{ position: "relative", width: "min(88vw, 480px)", aspectRatio: "1 / 1", borderRadius: "50%", overflow: "hidden", boxShadow: "0 24px 60px rgba(0,0,0,0.5)", background: "#ffffff", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <img src={src} alt={nombre ? `Foto de ${nombre}` : "Foto de perfil"}
              style={{ width: ESCALA_FOTO, height: ESCALA_FOTO, objectFit: "contain", display: "block" }} />
            <button type="button" onClick={() => setAmpliada(false)} aria-label="Cerrar foto"
              style={{ position: "absolute", top: 10, right: 10, width: 36, height: 36, borderRadius: 10, border: "none", background: "rgba(0,0,0,0.55)", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}>
              <X size={18} />
            </button>
          </div>
          {nombre && <p style={{ position: "absolute", bottom: 28, left: 0, right: 0, textAlign: "center", color: "#fff", fontWeight: 700, margin: 0 }}>{nombre}</p>}
        </div>
      )}
    </>
  );
}

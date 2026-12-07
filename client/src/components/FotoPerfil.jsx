/**
 * FotoPerfil.jsx — Foto de perfil del empleado (desde Zoho) con ampliación.
 *
 * Muestra la foto completa en un marco cuadrado redondeado. Si no carga, muestra
 * las iniciales (o el icono de respaldo). Al presionarla se abre a tamaño grande
 * en un portal sobre toda la pantalla: se cierra con clic fuera, con el botón o
 * con Escape. Los clics dentro de la ampliada no llegan a los elementos padre
 * (tarjetas, filas o paneles que tengan su propio clic).
 *
 * @module client/components/FotoPerfil
 * @exports FotoPerfil (default)
 */
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";

/**
 * `relleno` (px): si es > 0, la foto se muestra dentro de un marco con `fondo`
 * y ese margen, con esquinas redondeadas. Sirve en temas oscuros, donde la foto
 * (de fondo blanco) no debe verse como un cuadro blanco suelto.
 */
export default function FotoPerfil({ src, nombre = "", size = 40, borde = "#fff", fondo = "#f1f5f9", colorTexto = "#64748B", ampliable = true, relleno = 0, children }) {
  const [fallo, setFallo]       = useState(false);
  const [ampliada, setAmpliada] = useState(false);

  // Si la foto cambia (p. ej. tras resincronizar con Zoho), se vuelve a intentar cargar.
  useEffect(() => { setFallo(false); }, [src]);

  useEffect(() => {
    if (!ampliada) return undefined;
    const k = (e) => { if (e.key === "Escape") setAmpliada(false); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [ampliada]);

  const iniciales = (nombre || "").split(" ").filter(Boolean).slice(0, 2).map(p => p[0]?.toUpperCase() || "").join("");
  const hayFoto = Boolean(src) && !fallo;
  const etiqueta = nombre ? `Foto de ${nombre}` : "Foto de perfil";

  const contenido = hayFoto
    ? <img src={src} alt={etiqueta} onError={() => setFallo(true)}
        style={{ width: "100%", height: "100%", objectFit: "contain", display: "block", borderRadius: relleno ? Math.round(size * 0.14) : 0 }} />
    : (children ?? <span style={{ fontSize: size * 0.36, fontWeight: 800, color: colorTexto, letterSpacing: "-0.02em" }}>{iniciales || "?"}</span>);

  const clic = hayFoto && ampliable ? (e) => { e?.stopPropagation(); setAmpliada(true); } : undefined;

  const ampliacion = ampliada && hayFoto ? createPortal(
    <div
      role="dialog" aria-modal="true" aria-label={etiqueta}
      onClick={(e) => { e.stopPropagation(); if (e.target === e.currentTarget) setAmpliada(false); }}
      onMouseDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
      style={{ position: "fixed", inset: 0, zIndex: 1200, background: "rgba(15,23,42,0.6)", display: "flex", alignItems: "center", justifyContent: "center", padding: 24, boxSizing: "border-box" }}>
      <div style={{ position: "relative", width: "min(88vw, 480px)", aspectRatio: "1 / 1", borderRadius: 16, overflow: "hidden", boxShadow: "0 24px 60px rgba(0,0,0,0.5)", background: "#ffffff", padding: "6%", boxSizing: "border-box" }}>
        <img src={src} alt={etiqueta} onError={() => setFallo(true)}
          style={{ width: "100%", height: "100%", objectFit: "contain", display: "block" }} />
        <button type="button" onClick={(e) => { e.stopPropagation(); setAmpliada(false); }} aria-label="Cerrar foto"
          style={{ position: "absolute", top: 10, right: 10, width: 36, height: 36, borderRadius: 10, border: "none", background: "rgba(0,0,0,0.55)", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}>
          <X size={18} />
        </button>
      </div>
      {nombre && <p style={{ position: "absolute", bottom: 28, left: 0, right: 0, textAlign: "center", color: "#fff", fontWeight: 700, margin: 0, pointerEvents: "none" }}>{nombre}</p>}
    </div>,
    document.body
  ) : null;

  return (
    <>
      <div
        role={clic ? "button" : undefined}
        tabIndex={clic ? 0 : undefined}
        aria-label={clic ? "Ampliar foto" : undefined}
        onClick={clic}
        onKeyDown={clic ? (e) => { if (e.key === "Enter") clic(e); } : undefined}
        style={{
          width: size, height: size, borderRadius: Math.round(size * 0.22), overflow: "hidden", flexShrink: 0,
          background: hayFoto && !relleno ? "#ffffff" : fondo,
          padding: hayFoto ? relleno : 0, border: `2px solid ${borde}`,
          display: "flex", alignItems: "center", justifyContent: "center",
          cursor: clic ? "zoom-in" : "default",
        }}>
        {contenido}
      </div>
      {ampliacion}
    </>
  );
}

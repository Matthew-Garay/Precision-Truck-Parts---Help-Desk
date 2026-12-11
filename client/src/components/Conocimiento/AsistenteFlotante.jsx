/**
 * AsistenteFlotante.jsx — Botón de chat abajo a la derecha que abre el asistente
 * de soporte en una ventana pequeña. Se monta una sola vez: al cerrarla se oculta
 * sin borrar la conversación, que se pierde al recargar la página.
 *
 * @module client/components/Conocimiento/AsistenteFlotante
 * @exports AsistenteFlotante (default)
 */
import { useEffect, useState } from "react";
import { MessageSquare, Monitor, X } from "lucide-react";
import AsistentePasos from "./AsistentePasos.jsx";
import { RADIUS } from "../../utils/design-system.js";
import { FS } from "../../utils/tipografia.js";

export default function AsistenteFlotante({ T, onCrearReporte, onPedirInsumo, onVerInventario, onVerIncidencias, onVerManual }) {
  const [abierto, setAbierto] = useState(false);
  const isDark = T.isDark;
  const superficie = isDark ? "#141720" : "#fff";
  const borde = isDark ? "rgba(255,255,255,0.12)" : T.border;

  useEffect(() => {
    if (!abierto) return;
    const alEscape = (e) => { if (e.key === "Escape") setAbierto(false); };
    window.addEventListener("keydown", alEscape);
    return () => window.removeEventListener("keydown", alEscape);
  }, [abierto]);

  return (
    <>
      <div role="dialog" aria-label="Asistente de soporte"
        style={{
          position: "fixed", right: 20, bottom: 88, zIndex: 900,
          width: "min(540px, calc(100vw - 40px))", height: "min(720px, calc(100vh - 120px))",
          display: abierto ? "flex" : "none", flexDirection: "column",
          background: superficie, border: `1px solid ${borde}`, borderRadius: RADIUS.lg,
          boxShadow: "0 12px 32px rgba(0,0,0,0.25)", overflow: "hidden",
        }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "10px 12px", borderBottom: `1px solid ${borde}` }}>
          <span style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
            <span aria-hidden="true" style={{ width: 32, height: 32, borderRadius: RADIUS.sm, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, background: T.isDark ? "rgba(244,121,32,0.16)" : "rgba(244,121,32,0.12)", color: "#F47920" }}>
              <Monitor size={17} />
            </span>
            <span style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
              <span style={{ fontSize: FS.cuerpo, fontWeight: 700, color: T.text }}>Asistente de soporte</span>
              <span style={{ fontSize: FS.etiqueta, color: T.textFaint }}>Pasos, tickets e insumos</span>
            </span>
          </span>
          <button type="button" onClick={() => setAbierto(false)} aria-label="Cerrar asistente"
            style={{ width: 28, height: 28, display: "flex", alignItems: "center", justifyContent: "center", border: "none", background: "transparent", color: T.textFaint, cursor: "pointer", borderRadius: RADIUS.sm }}>
            <X size={16} />
          </button>
        </div>
        <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", padding: 10 }}>
          <AsistentePasos T={T} onCrearReporte={onCrearReporte} onPedirInsumo={onPedirInsumo} onVerInventario={onVerInventario} onVerIncidencias={onVerIncidencias} onVerManual={onVerManual} compacto />
        </div>
      </div>

      <button type="button" onClick={() => setAbierto(v => !v)}
        aria-label={abierto ? "Cerrar asistente" : "Abrir asistente de soporte"} aria-expanded={abierto}
        style={{
          position: "fixed", right: 20, bottom: 20, zIndex: 900,
          width: 52, height: 52, borderRadius: "50%", border: "none",
          background: "#F47920", color: "#fff", cursor: "pointer",
          boxShadow: "0 6px 18px rgba(0,0,0,0.25)",
          display: "flex", alignItems: "center", justifyContent: "center",
        }}>
        {abierto ? <X size={22} /> : <MessageSquare size={22} />}
      </button>
    </>
  );
}

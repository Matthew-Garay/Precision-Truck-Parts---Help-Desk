/**
 * AsistentePasos.jsx — Chat de soporte: describes el problema, recibe pasos y
 * puedes preguntar de seguimiento. La conversación vive solo en esta pantalla.
 *
 * Llama a POST /api/asistente/pasos con el historial reciente como contexto.
 * Los pasos vienen de la base de conocimiento cuando hay material; si no, el
 * servidor lo indica. Si nada sirve, el botón lleva a crear un ticket.
 *
 * @module client/components/Conocimiento/AsistentePasos
 * @exports AsistentePasos (default)
 */
import { useRef, useState } from "react";
import { BookOpen } from "lucide-react";
import { apiFetch } from "../../services/api-client.js";
import { RADIUS } from "../../utils/design-system.js";
import { FS } from "../../utils/tipografia.js";

const MAX = 500;
const TURNOS_ENVIADOS = 6;

// Negritas **así** dentro de una línea.
function negritas(texto) {
  return texto.split(/(\*\*[^*]+\*\*)/).map((parte, i) =>
    parte.startsWith("**") && parte.endsWith("**")
      ? <strong key={i}>{parte.slice(2, -2)}</strong>
      : <span key={i}>{parte}</span>);
}

// Respuesta del asistente: párrafos, pasos numerados y viñetas. Sin HTML del servidor.
function RespuestaFormateada({ texto, T }) {
  const lineas = texto.split("\n").map(l => l.trim()).filter(Boolean);
  const bloques = [];
  for (const l of lineas) {
    const esNumero = /^\d+[.)]\s+/.test(l);
    const esViñeta = /^[-•]\s+/.test(l);
    const tipo = esNumero ? "ol" : esViñeta ? "ul" : "p";
    const contenido = l.replace(/^(\d+[.)]|[-•])\s+/, "");
    const ultimo = bloques[bloques.length - 1];
    if (tipo !== "p" && ultimo && ultimo.tipo === tipo) ultimo.items.push(contenido);
    else if (tipo === "p") bloques.push({ tipo, texto: contenido });
    else bloques.push({ tipo, items: [contenido] });
  }
  const estiloItem = { fontSize: FS.cuerpo, color: T.text, lineHeight: 1.5 };
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      {bloques.map((b, i) => {
        if (b.tipo === "p") return <p key={i} style={{ margin: 0, ...estiloItem }}>{negritas(b.texto)}</p>;
        const Lista = b.tipo;
        return (
          <Lista key={i} style={{ margin: 0, paddingLeft: 22, display: "flex", flexDirection: "column", gap: 6 }}>
            {b.items.map((it, j) => <li key={j} style={estiloItem}>{negritas(it)}</li>)}
          </Lista>
        );
      })}
    </div>
  );
}

export default function AsistentePasos({ T, onCrearReporte, onPedirInsumo, onVerInventario, onVerIncidencias, onVerManual, compacto = false }) {
  const isDark = T.isDark;
  const [mensajes, setMensajes] = useState([]);
  const [texto, setTexto] = useState("");
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState("");
  const finRef = useRef(null);

  const borde = isDark ? "rgba(255,255,255,0.08)" : T.border;
  const superficie = isDark ? "#141720" : "#fff";
  const listo = texto.trim().length >= 5 && !cargando;

  const enviar = async (e) => {
    e?.preventDefault();
    if (!listo) return;
    const problema = texto.trim();
    // Contexto: los turnos anteriores, sin el mensaje que se está enviando.
    const historial = mensajes.slice(-TURNOS_ENVIADOS).map(m => ({
      rol: m.rol,
      texto: m.rol === "usuario" ? m.texto : m.pasos,
    }));
    setMensajes(prev => [...prev, { rol: "usuario", texto: problema }]);
    setTexto("");
    setCargando(true);
    setError("");
    try {
      const r = await apiFetch("/api/asistente/pasos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ problema, historial }),
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(data.error || "No se pudieron generar los pasos.");
      setMensajes(prev => [...prev, {
        rol: "asistente", pasos: data.pasos, generico: data.generico, fuentes: data.fuentes || [], manuales: data.manuales || [], usaInventario: Boolean(data.usaInventario), usaCatalogo: Boolean(data.usaCatalogo), destino: data.destino || "ninguno",
      }]);
    } catch (err) {
      setError(err.message || "No se pudieron generar los pasos.");
    } finally {
      setCargando(false);
      setTimeout(() => finRef.current?.scrollIntoView({ block: "nearest" }), 0);
    }
  };

  const nuevaConversacion = () => {
    setMensajes([]);
    setError("");
  };

  const onTecla = (e) => {
    if (e.key === "Enter" && !e.shiftKey) enviar(e);
  };

  return (
    <section aria-label="Asistente de soporte"
      style={compacto
        ? { display: "flex", flexDirection: "column", flex: 1, minHeight: 0, gap: 8 }
        : { maxWidth: 700, margin: "24px auto 0", padding: "0 16px" }}>
      {!compacto && (
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, marginBottom: 8, flexWrap: "wrap" }}>
          <h2 style={{ margin: 0, fontSize: FS.cuerpo, fontWeight: 700, color: T.text }}>
            ¿Qué problema tienes? Te damos los pasos para resolverlo.
          </h2>
          {mensajes.length > 0 && (
            <button type="button" onClick={nuevaConversacion}
              style={{ height: 30, padding: "0 12px", borderRadius: RADIUS.sm, border: `1px solid ${borde}`, background: "transparent", color: T.textFaint, fontSize: FS.etiqueta, cursor: "pointer" }}>
              Nueva conversación
            </button>
          )}
        </div>
      )}

      {mensajes.length > 0 && (
        <div role="log" aria-live="polite" aria-label="Conversación"
          style={{ display: "flex", flexDirection: "column", gap: 10, ...(compacto ? { flex: 1, minHeight: 0 } : { maxHeight: 460 }), overflowY: "auto", padding: 12, background: superficie, border: `1px solid ${borde}`, borderRadius: RADIUS.lg }}>
          {mensajes.map((m, i) => m.rol === "usuario" ? (
            <div key={i} style={{ alignSelf: "flex-end", maxWidth: "85%", padding: "8px 12px", borderRadius: RADIUS.card, background: isDark ? "#2a2010" : "#fff4ea", color: T.text, fontSize: FS.cuerpo, whiteSpace: "pre-wrap" }}>
              {m.texto}
            </div>
          ) : (
            <div key={i} style={{ alignSelf: "stretch", padding: 12, borderRadius: RADIUS.card, border: `1px solid ${borde}`, background: isDark ? "#0f1117" : "#fafafa" }}>
              <RespuestaFormateada texto={m.pasos || ""} T={T} />
              <p style={{ margin: "10px 0 0", fontSize: FS.etiqueta, color: T.textFaint }}>
                {m.usaCatalogo
                  ? "Basado en el catálogo de insumos."
                  : m.usaInventario
                  ? "Basado en el inventario actual."
                  : m.generico
                    ? "No encontramos un artículo para esto: son pasos generales."
                    : `Fuente: ${m.fuentes.map(f => f.titulo).join(", ")}`}
              </p>
              {onVerManual && m.manuales?.length > 0 && (
                <div style={{ marginTop: 12 }}>
                  <div style={{ fontSize: FS.etiqueta, fontWeight: 700, color: T.textFaint, marginBottom: 6 }}>Manuales relacionados</div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    {m.manuales.slice(0, 3).map(x => (
                      <button key={`${x.tipo}-${x.id}`} type="button" onClick={() => onVerManual(x)}
                        style={{ display: "flex", alignItems: "center", gap: 6, textAlign: "left", padding: "6px 10px", borderRadius: RADIUS.sm, border: `1px solid ${borde}`, background: "transparent", color: T.text, fontSize: FS.cuerpo, cursor: "pointer" }}>
                        <BookOpen size={14} style={{ flexShrink: 0, color: "#F47920" }} />
                        <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{x.titulo}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {(() => {
                // Empleado: insumo → solicitud; problema técnico → reporte.
                // Administrador (sin esas acciones): ir a Inventario o a Incidencias.
                const accion = m.destino === "insumo" && onPedirInsumo
                  ? { texto: "Pedir este insumo", fn: onPedirInsumo }
                  : onCrearReporte
                    ? { texto: m.destino === "ticket" ? "Hacer reporte" : "No funcionó: hacer reporte", fn: onCrearReporte }
                    : m.destino === "insumo" && onVerInventario
                      ? { texto: "Ver inventario", fn: onVerInventario }
                      : m.destino === "ticket" && onVerIncidencias
                        ? { texto: "Ver incidencias", fn: onVerIncidencias }
                        : null;
                return accion ? (
                  <button type="button" onClick={accion.fn}
                    style={{ marginTop: 10, height: 34, padding: "0 14px", borderRadius: RADIUS.sm, border: `1px solid ${borde}`, background: "transparent", color: T.text, fontWeight: 700, fontSize: FS.cuerpo, cursor: "pointer" }}>
                    {accion.texto}
                  </button>
                ) : null;
              })()}
            </div>
          ))}
          {cargando && <p style={{ margin: 0, fontSize: FS.etiqueta, color: T.textFaint }}>Buscando pasos…</p>}
          <div ref={finRef} />
        </div>
      )}

      {error && (
        <p role="alert" style={{ margin: "0 0 10px", padding: "10px 12px", borderRadius: RADIUS.sm, background: "#fee2e2", color: "#991b1b", fontSize: FS.cuerpo }}>{error}</p>
      )}

      <form onSubmit={enviar} style={{ background: superficie, border: `1px solid ${borde}`, borderRadius: RADIUS.lg, padding: 12, display: "flex", flexDirection: "column", gap: 8 }}>
        <label htmlFor="asistente-problema" style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)" }}>
          Describe tu problema
        </label>
        <textarea id="asistente-problema" value={texto} onChange={e => setTexto(e.target.value.slice(0, MAX))} onKeyDown={onTecla}
          rows={2} placeholder={mensajes.length ? "Escribe el seguimiento, por ejemplo: sigue sin funcionar" : "Ejemplo: la impresora de recepción no imprime"}
          style={{ width: "100%", boxSizing: "border-box", padding: 10, borderRadius: RADIUS.sm, border: `1px solid ${borde}`, background: isDark ? "#0f1117" : "#fff", color: T.text, fontSize: FS.cuerpo, fontFamily: "inherit", resize: "vertical" }} />
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <span style={{ fontSize: FS.etiqueta, color: T.textFaint }}>
            {texto.length}/{MAX}{compacto ? "" : " · Enter envía, Shift+Enter salta de línea"}
          </span>
          {compacto && mensajes.length > 0 && (
            <button type="button" onClick={nuevaConversacion}
              style={{ height: 30, padding: "0 10px", borderRadius: RADIUS.sm, border: `1px solid ${borde}`, background: "transparent", color: T.textFaint, fontSize: FS.etiqueta, cursor: "pointer" }}>
              Nueva conversación
            </button>
          )}
          <button type="submit" disabled={!listo}
            style={{ height: 38, padding: "0 18px", borderRadius: RADIUS.sm, border: "none", background: "#F47920", color: "#fff", fontWeight: 700, fontSize: FS.cuerpo, cursor: cargando ? "wait" : "pointer", opacity: listo ? 1 : 0.6 }}>
            {cargando ? "Buscando pasos…" : mensajes.length ? "Enviar" : "Dame los pasos"}
          </button>
        </div>
      </form>
    </section>
  );
}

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
import { useEffect, useRef, useState } from "react";
import { BookOpen, Camera, Copy, X } from "lucide-react";
import { apiFetch } from "../../services/api-client.js";
import { getUsuario } from "../../utils/session.js";
import { RADIUS } from "../../utils/design-system.js";
import { FS } from "../../utils/tipografia.js";
import { sugerenciasPara } from "../../utils/asistente-sugerencias.js";

const MAX = 500;
const TURNOS_ENVIADOS = 6;
// Tiempo máximo de espera de una respuesta del asistente.
const TIEMPO_MAX_MS = 60_000;


// Negritas **así** y folios (ST-AAAAMMDD-NNNN) dentro de una línea. El folio se muestra en monoespaciado.
const TROZO_FORMATO = /(\*\*[^*]+\*\*|\b[A-Z]{2,4}-\d{8}-\d{1,6}\b)/;
const ES_FOLIO = /^[A-Z]{2,4}-\d{8}-\d{1,6}$/;
function negritas(texto) {
  return texto.split(TROZO_FORMATO).map((parte, i) => {
    if (parte.startsWith("**") && parte.endsWith("**") && parte.length > 4) return <strong key={i}>{parte.slice(2, -2)}</strong>;
    if (ES_FOLIO.test(parte)) return <span key={i} style={{ fontFamily: "monospace", fontWeight: 700, whiteSpace: "nowrap" }}>{parte}</span>;
    return <span key={i}>{parte}</span>;
  });
}

// Respuesta del asistente: párrafos, pasos numerados y viñetas. Sin HTML del servidor.
function RespuestaFormateada({ texto, T }) {
  const lineas = texto.split("\n").map(l => l.trim()).filter(Boolean);
  const bloques = [];
  for (const l of lineas) {
    const esNumero = /^\d+[.)]\s+/.test(l);
    const esViñeta = /^[-•]\s+/.test(l);
    const esFlecha = /^→\s*/.test(l);
    const tipo = esNumero ? "ol" : esViñeta ? "ul" : esFlecha ? "flecha" : "p";
    const contenido = esFlecha ? l.replace(/^→\s*/, "") : l.replace(/^(\d+[.)]|[-•])\s+/, "");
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
        if (b.tipo === "flecha") return (
          <div key={i} style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {b.items.map((it, j) => (
              <div key={j} style={{ display: "flex", gap: 8, ...estiloItem }}>
                <span aria-hidden="true" style={{ color: "#F47920", fontWeight: 700, flexShrink: 0 }}>→</span>
                <span>{negritas(it)}</span>
              </div>
            ))}
          </div>
        );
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

const PRIORIDADES_TICKET = ["Urgente", "Alta", "Media", "Baja"];

// Propuesta de ticket: la persona revisa y confirma. Nada se crea sin el botón.
function TarjetaTicket({ ticket, T, onEstado }) {
  const isDark = T.isDark;
  const borde = isDark ? "rgba(255,255,255,0.08)" : T.border;
  const fondo = isDark ? "#0f1117" : "#fafafa";
  const [titulo, setTitulo] = useState(ticket.titulo);
  const [copiado, setCopiado] = useState(false);
  const [prioridad, setPrioridad] = useState(ticket.prioridad);
  const [categoria, setCategoria] = useState(ticket.id_categoria ? String(ticket.id_categoria) : "");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");
  const [foto, setFoto] = useState(null);
  const campo = { width: "100%", height: 36, padding: "0 10px", borderRadius: RADIUS.sm, border: `1px solid ${borde}`, background: isDark ? "#141720" : "#fff", color: T.text, fontSize: FS.cuerpo, boxSizing: "border-box" };
  const etiqueta = { display: "flex", flexDirection: "column", gap: 4, fontSize: FS.etiqueta, fontWeight: 700, color: T.textFaint };

  if (ticket.estado === "creado") {
    return (
      <div role="status" style={{ alignSelf: "stretch", padding: 12, borderRadius: RADIUS.card, border: `1px solid ${borde}`, background: fondo, fontSize: FS.cuerpo, color: T.text }}>
        Ticket creado: folio <strong>{ticket.folio}</strong>. Soporte lo atenderá.
      </div>
    );
  }
  if (ticket.estado === "descartado") {
    return <p style={{ margin: 0, alignSelf: "stretch", fontSize: FS.etiqueta, color: T.textFaint }}>Propuesta descartada.</p>;
  }

  const crear = async () => {
    setError("");
    if (!titulo.trim()) { setError("Escribe un título."); return; }
    if (!categoria) { setError("Elige una categoría."); return; }
    const datos = new FormData();
    datos.append("titulo", titulo.trim());
    datos.append("descripcion", ticket.descripcion);
    datos.append("prioridad", prioridad);
    datos.append("id_categoria", categoria);
    if (foto) {
      if (foto.size > 10 * 1024 * 1024) { setError("La foto pesa más de 10 MB. Elige una más ligera."); return; }
      datos.append("evidencias", foto);
    }
    setEnviando(true);
    try {
      const r = await apiFetch("/api/tickets", { method: "POST", body: datos });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(data.error || "No se pudo crear el ticket.");
      onEstado({ estado: "creado", folio: data.folio_ticket });
    } catch (err) {
      setError(err.message || "No se pudo crear el ticket.");
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div role="group" aria-label="Propuesta de ticket" style={{ alignSelf: "stretch", padding: 12, borderRadius: RADIUS.card, border: `1px solid ${borde}`, background: fondo, display: "flex", flexDirection: "column", gap: 10 }}>
      <p style={{ margin: 0, fontSize: FS.cuerpo, fontWeight: 700, color: T.text }}>Propuesta de ticket</p>
      <label style={etiqueta}>Título
        <input value={titulo} maxLength={200} onChange={e => setTitulo(e.target.value)} style={campo} />
      </label>
      <label style={etiqueta}>Categoría
        <select value={categoria} onChange={e => setCategoria(e.target.value)} style={campo}>
          <option value="">Elige una categoría</option>
          {ticket.categorias.map(c => <option key={c.id} value={String(c.id)}>{c.nombre}</option>)}
        </select>
      </label>
      {ticket.aviso && (
        <p role="note" style={{ margin: 0, fontSize: FS.etiqueta, color: "#b45309" }}>{ticket.aviso}</p>
      )}
      {ticket.necesitaFoto && (
        <div role="note" style={{ padding: "8px 10px", borderRadius: RADIUS.sm, background: isDark ? "rgba(245,158,11,0.10)" : "#fffbeb", border: "1px solid #fcd34d", fontSize: FS.etiqueta, color: isDark ? "#fcd34d" : "#92400e", display: "flex", flexDirection: "column", gap: 4 }}>
          <span style={{ fontWeight: 700 }}>Conviene adjuntar una foto</span>
          <span>{ticket.queAdjuntar}</span>
        </div>
      )}
      <label style={etiqueta}>Foto{ticket.necesitaFoto ? "" : " (opcional)"}
        <input type="file" accept="image/jpeg,image/png,image/webp" onChange={e => setFoto(e.target.files?.[0] ?? null)} style={{ fontSize: FS.etiqueta, color: T.text }} />
      </label>
      {!ticket.id_categoria && (
        <p style={{ margin: 0, fontSize: FS.etiqueta, color: T.textFaint }}>No estoy seguro de la categoría: elígela tú.</p>
      )}
      <label style={etiqueta}>Prioridad
        <select value={prioridad} onChange={e => setPrioridad(e.target.value)} style={campo}>
          {PRIORIDADES_TICKET.map(p => <option key={p} value={p}>{p}</option>)}
        </select>
      </label>
      <div style={{ fontSize: FS.etiqueta, color: T.textFaint, whiteSpace: "pre-wrap" }}>
        <span style={{ fontWeight: 700 }}>Descripción: </span>{ticket.descripcion}
      </div>
      <div style={{ display: "flex", justifyContent: "flex-end" }}>
        <button type="button" onClick={async () => setCopiado(await copiarTexto(`${titulo.trim()}\n\n${ticket.descripcion}`))}
          style={{ height: 30, padding: "0 12px", borderRadius: RADIUS.sm, border: `1px solid ${borde}`, background: "transparent", color: T.text, fontWeight: 700, fontSize: FS.etiqueta, cursor: "pointer", display: "flex", alignItems: "center", gap: 6 }}>
          <Copy size={13} /> {copiado ? "Copiado" : "Copiar título y descripción"}
        </button>
      </div>
      {error && <p role="alert" style={{ margin: 0, fontSize: FS.etiqueta, color: "#dc2626" }}>{error}</p>}
      <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", flexWrap: "wrap" }}>
        <button type="button" onClick={() => onEstado({ estado: "descartado" })} disabled={enviando}
          style={{ height: 34, padding: "0 14px", borderRadius: RADIUS.sm, border: `1px solid ${borde}`, background: "transparent", color: T.textFaint, fontWeight: 700, fontSize: FS.cuerpo, cursor: "pointer" }}>
          Descartar
        </button>
        <button type="button" onClick={crear} disabled={enviando}
          style={{ height: 34, padding: "0 14px", borderRadius: RADIUS.sm, border: "none", background: "#F47920", color: "#fff", fontWeight: 700, fontSize: FS.cuerpo, cursor: enviando ? "wait" : "pointer", opacity: enviando ? 0.7 : 1 }}>
          {enviando ? "Creando…" : "Crear ticket"}
        </button>
      </div>
    </div>
  );
}

// Propuesta de solicitud de insumo: la persona ajusta cantidad, prioridad y motivo, y confirma.
function TarjetaSolicitud({ solicitud, T, onEstado }) {
  const isDark = T.isDark;
  const borde = isDark ? "rgba(255,255,255,0.08)" : T.border;
  const fondo = isDark ? "#0f1117" : "#fafafa";
  const [indice, setIndice] = useState(0);
  const insumo = solicitud.insumos[indice];
  const ajustada = insumo.ajustada;
  const [cantidad, setCantidad] = useState(String(insumo.cantidad));
  const elegirInsumo = (n) => {
    setIndice(n);
    setCantidad(String(solicitud.cantidadPedida));
  };
  const [prioridad, setPrioridad] = useState(solicitud.prioridad);
  const [motivo, setMotivo] = useState(solicitud.observaciones_generales);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");
  const campo = { width: "100%", height: 36, padding: "0 10px", borderRadius: RADIUS.sm, border: `1px solid ${borde}`, background: isDark ? "#141720" : "#fff", color: T.text, fontSize: FS.cuerpo, boxSizing: "border-box" };
  const etiqueta = { display: "flex", flexDirection: "column", gap: 4, fontSize: FS.etiqueta, fontWeight: 700, color: T.textFaint };

  if (solicitud.estado === "creado") {
    return (
      <div role="status" style={{ alignSelf: "stretch", padding: 12, borderRadius: RADIUS.card, border: `1px solid ${borde}`, background: fondo, fontSize: FS.cuerpo, color: T.text }}>
        Solicitud creada: folio <strong>{solicitud.folio}</strong>. Puedes seguirla en Mis solicitudes.
      </div>
    );
  }
  if (solicitud.estado === "descartado") {
    return <p style={{ margin: 0, alignSelf: "stretch", fontSize: FS.etiqueta, color: T.textFaint }}>Propuesta descartada.</p>;
  }

  const cantidadNum = Number.parseInt(cantidad, 10);
  const cantidadValida = Number.isInteger(cantidadNum) && cantidadNum >= 1 && cantidadNum <= 50;

  const crear = async () => {
    setError("");
    if (!cantidadValida) { setError("La cantidad debe ser de 1 a 50."); return; }
    if (!motivo.trim()) { setError("Escribe el motivo de la solicitud."); return; }
    setEnviando(true);
    try {
      const r = await apiFetch("/api/solicitudes", {
        method: "POST",
        body: {
          prioridad,
          id_empleado: solicitud.id_empleado,
          insumos: [{ id_insumo: insumo.id_insumo, cantidad: cantidadNum }],
          observaciones_generales: motivo.trim(),
        },
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(data.error || "No se pudo crear la solicitud.");
      onEstado({ estado: "creado", folio: data.folio_solicitud });
    } catch (err) {
      setError(err.message || "No se pudo crear la solicitud.");
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div role="group" aria-label="Propuesta de solicitud" style={{ alignSelf: "stretch", padding: 12, borderRadius: RADIUS.card, border: `1px solid ${borde}`, background: fondo, display: "flex", flexDirection: "column", gap: 10 }}>
      <p style={{ margin: 0, fontSize: FS.cuerpo, fontWeight: 700, color: T.text }}>Propuesta de solicitud de insumo</p>
      {solicitud.insumos.length > 1 ? (
        // Las opciones se ven de una vez: la persona elige y luego confirma, sin preguntas extra.
        <div role="radiogroup" aria-label="Elige el insumo" style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <span style={{ fontSize: FS.etiqueta, fontWeight: 700, color: T.textFaint }}>Elige el insumo:</span>
          {solicitud.insumos.map((i, n) => {
            const elegido = n === indice;
            return (
              <button key={i.id_insumo} type="button" role="radio" aria-checked={elegido} onClick={() => elegirInsumo(n)}
                style={{ textAlign: "left", padding: "8px 10px", borderRadius: RADIUS.sm, border: `1px solid ${elegido ? "#F47920" : borde}`, background: elegido ? (isDark ? "rgba(244,121,32,0.14)" : "rgba(244,121,32,0.08)") : "transparent", color: T.text, fontSize: FS.cuerpo, cursor: "pointer" }}>
                <strong>{i.nombre}</strong>
                {(i.marca || i.modelo) && <span style={{ color: T.textFaint }}> · {[i.marca, i.modelo].filter(Boolean).join(" ")}</span>}
              </button>
            );
          })}
        </div>
      ) : (
        <div style={{ fontSize: FS.cuerpo, color: T.text }}>
          <strong>{insumo.nombre}</strong>
          {(insumo.marca || insumo.modelo) && <span style={{ color: T.textFaint }}> · {[insumo.marca, insumo.modelo].filter(Boolean).join(" ")}</span>}
        </div>
      )}
      {ajustada && (
        <p style={{ margin: 0, fontSize: FS.etiqueta, color: "#b45309" }}>No hay suficientes unidades para la cantidad pedida. Reduce la cantidad.</p>
      )}
      <label style={etiqueta}>Cantidad
        <input type="number" min={1} max={50} value={cantidad} onChange={e => setCantidad(e.target.value)} style={campo} />
      </label>
      <label style={etiqueta}>Prioridad
        <select value={prioridad} onChange={e => setPrioridad(e.target.value)} style={campo}>
          {PRIORIDADES_TICKET.map(p => <option key={p} value={p}>{p}</option>)}
        </select>
      </label>
      <label style={etiqueta}>Motivo
        <textarea value={motivo} maxLength={2000} rows={2} onChange={e => setMotivo(e.target.value)}
          style={{ ...campo, height: "auto", padding: "8px 10px", resize: "vertical" }} />
      </label>
      {error && <p role="alert" style={{ margin: 0, fontSize: FS.etiqueta, color: "#dc2626" }}>{error}</p>}
      <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", flexWrap: "wrap" }}>
        <button type="button" onClick={() => onEstado({ estado: "descartado" })} disabled={enviando}
          style={{ height: 34, padding: "0 14px", borderRadius: RADIUS.sm, border: `1px solid ${borde}`, background: "transparent", color: T.textFaint, fontWeight: 700, fontSize: FS.cuerpo, cursor: "pointer" }}>
          Descartar
        </button>
        <button type="button" onClick={crear} disabled={enviando}
          style={{ height: 34, padding: "0 14px", borderRadius: RADIUS.sm, border: "none", background: "#F47920", color: "#fff", fontWeight: 700, fontSize: FS.cuerpo, cursor: enviando ? "wait" : "pointer", opacity: enviando ? 0.7 : 1 }}>
          {enviando ? "Creando…" : "Crear solicitud"}
        </button>
      </div>
    </div>
  );
}

// Reabrir un ticket resuelto ("sigue fallando"). La persona confirma y puede ajustar el motivo.
function TarjetaReabrir({ reabrir, T, onEstado }) {
  const isDark = T.isDark;
  const borde = isDark ? "rgba(255,255,255,0.08)" : T.border;
  const fondo = isDark ? "#0f1117" : "#fafafa";
  const [motivo, setMotivo] = useState(reabrir.motivo || "");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");
  const etiqueta = { display: "flex", flexDirection: "column", gap: 4, fontSize: FS.etiqueta, fontWeight: 700, color: T.textFaint };

  if (reabrir.estado === "reabierto") {
    return (
      <div role="status" style={{ alignSelf: "stretch", padding: 12, borderRadius: RADIUS.card, border: `1px solid ${borde}`, background: fondo, fontSize: FS.cuerpo, color: T.text }}>
        Ticket <strong>{reabrir.folio_ticket}</strong> reabierto. Soporte lo revisará; conserva todo el historial.
      </div>
    );
  }
  if (reabrir.estado === "descartado") {
    return <p style={{ margin: 0, alignSelf: "stretch", fontSize: FS.etiqueta, color: T.textFaint }}>Propuesta descartada.</p>;
  }

  const reabrirTicket = async () => {
    setError("");
    if (!motivo.trim()) { setError("Describe qué volvió a fallar."); return; }
    setEnviando(true);
    try {
      const r = await apiFetch(`/api/tickets/${reabrir.id_ticket}/reabrir`, { method: "PATCH", body: { motivo: motivo.trim() } });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(data.error || "No se pudo reabrir el ticket.");
      onEstado({ estado: "reabierto" });
    } catch (err) {
      setError(err.message || "No se pudo reabrir el ticket.");
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div role="group" aria-label="Propuesta para reabrir ticket" style={{ alignSelf: "stretch", padding: 12, borderRadius: RADIUS.card, border: `1px solid ${borde}`, background: fondo, display: "flex", flexDirection: "column", gap: 10 }}>
      <p style={{ margin: 0, fontSize: FS.cuerpo, fontWeight: 700, color: T.text }}>
        Reabrir el ticket <span style={{ fontFamily: "monospace" }}>{reabrir.folio_ticket}</span>
      </p>
      <p style={{ margin: 0, fontSize: FS.etiqueta, color: T.textFaint }}>{reabrir.titulo}</p>
      <label style={etiqueta}>Qué volvió a fallar
        <textarea value={motivo} maxLength={500} rows={2} onChange={e => setMotivo(e.target.value)}
          style={{ width: "100%", boxSizing: "border-box", padding: "8px 10px", borderRadius: RADIUS.sm, border: `1px solid ${borde}`, background: isDark ? "#141720" : "#fff", color: T.text, fontSize: FS.cuerpo, fontFamily: "inherit", resize: "vertical" }} />
      </label>
      {error && <p role="alert" style={{ margin: 0, fontSize: FS.etiqueta, color: "#dc2626" }}>{error}</p>}
      <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", flexWrap: "wrap" }}>
        <button type="button" onClick={() => onEstado({ estado: "descartado" })} disabled={enviando}
          style={{ height: 34, padding: "0 14px", borderRadius: RADIUS.sm, border: `1px solid ${borde}`, background: "transparent", color: T.textFaint, fontWeight: 700, fontSize: FS.cuerpo, cursor: "pointer" }}>
          Descartar
        </button>
        <button type="button" onClick={reabrirTicket} disabled={enviando}
          style={{ height: 34, padding: "0 14px", borderRadius: RADIUS.sm, border: "none", background: "#F47920", color: "#fff", fontWeight: 700, fontSize: FS.cuerpo, cursor: enviando ? "wait" : "pointer", opacity: enviando ? 0.7 : 1 }}>
          {enviando ? "Reabriendo…" : "Reabrir ticket"}
        </button>
      </div>
    </div>
  );
}

// Propuesta de descripción de un insumo desde su foto. Solo el administrador la guarda: elige el insumo,
// revisa el texto y confirma. Si el insumo ya tiene descripción, pide confirmar el reemplazo.
function TarjetaDescripcion({ propuesta, T, onEstado }) {
  const isDark = T.isDark;
  const borde = isDark ? "rgba(255,255,255,0.08)" : T.border;
  const fondo = isDark ? "#0f1117" : "#fafafa";
  const [indice, setIndice] = useState(propuesta.candidatos.length === 1 ? 0 : -1);
  const [texto, setTexto] = useState(propuesta.descripcion || "");
  const [reemplazar, setReemplazar] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");
  const campo = { width: "100%", boxSizing: "border-box", padding: "8px 10px", borderRadius: RADIUS.sm, border: `1px solid ${borde}`, background: isDark ? "#141720" : "#fff", color: T.text, fontSize: FS.cuerpo, fontFamily: "inherit", resize: "vertical" };
  const etiqueta = { display: "flex", flexDirection: "column", gap: 4, fontSize: FS.etiqueta, fontWeight: 700, color: T.textFaint };

  if (propuesta.estado === "guardado") {
    return <div role="status" style={{ alignSelf: "stretch", padding: 12, borderRadius: RADIUS.card, border: `1px solid ${borde}`, background: fondo, fontSize: FS.cuerpo, color: T.text }}>Descripción guardada en <strong>{propuesta.insumoNombre}</strong>.</div>;
  }
  if (propuesta.estado === "descartado") {
    return <p style={{ margin: 0, alignSelf: "stretch", fontSize: FS.etiqueta, color: T.textFaint }}>Propuesta descartada.</p>;
  }

  const elegido = indice >= 0 ? propuesta.candidatos[indice] : null;
  const tieneDescripcion = Boolean(elegido?.descripcion);
  const largo = texto.trim().length;
  const textoValido = largo >= 10 && largo <= 1000;
  const puedeGuardar = Boolean(elegido) && textoValido && (!tieneDescripcion || reemplazar) && !enviando;

  const guardar = async () => {
    setError("");
    setEnviando(true);
    try {
      const r = await apiFetch(`/api/solicitudes/insumos/${elegido.id_insumo}`, { method: "PUT", body: { descripcion: texto.trim() } });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(data.error || "No se pudo guardar la descripción.");
      onEstado({ estado: "guardado", insumoNombre: elegido.nombre });
    } catch (err) {
      setError(err.message || "No se pudo guardar la descripción.");
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div role="group" aria-label="Descripción propuesta" style={{ alignSelf: "stretch", padding: 12, borderRadius: RADIUS.card, border: `1px solid ${borde}`, background: fondo, display: "flex", flexDirection: "column", gap: 10 }}>
      <p style={{ margin: 0, fontSize: FS.cuerpo, fontWeight: 700, color: T.text }}>Descripción propuesta desde la foto</p>
      <div style={{ fontSize: FS.cuerpo, color: T.text }}>
        <strong>{propuesta.nombre || "Sin nombre"}</strong>
        {(propuesta.marca || propuesta.modelo) && <span style={{ color: T.textFaint }}> · {[propuesta.marca, propuesta.modelo].filter(Boolean).join(" ")}</span>}
      </div>
      <label style={etiqueta}>Descripción
        <textarea value={texto} maxLength={1000} rows={3} onChange={(e) => setTexto(e.target.value)} style={campo} />
      </label>
      {propuesta.dudas && <p style={{ margin: 0, fontSize: FS.etiqueta, color: "#b45309" }}>No se ve con certeza: {propuesta.dudas}</p>}
      {propuesta.candidatos.length === 0 ? (
        <p style={{ margin: 0, fontSize: FS.etiqueta, color: "#b45309" }}>No encontré un insumo con esa marca o modelo. Créalo primero en Inventario y vuelve a describirlo.</p>
      ) : (
        <div role="radiogroup" aria-label="Insumo al que se guarda" style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <span style={{ fontSize: FS.etiqueta, fontWeight: 700, color: T.textFaint }}>¿A qué insumo la guardo?</span>
          {propuesta.candidatos.map((c, n) => {
            const sel = n === indice;
            return (
              <button key={c.id_insumo} type="button" role="radio" aria-checked={sel} onClick={() => { setIndice(n); setReemplazar(false); }}
                style={{ textAlign: "left", padding: "8px 10px", borderRadius: RADIUS.sm, border: `1px solid ${sel ? "#F47920" : borde}`, background: sel ? (isDark ? "rgba(244,121,32,0.14)" : "rgba(244,121,32,0.08)") : "transparent", color: T.text, fontSize: FS.cuerpo, cursor: "pointer" }}>
                <strong>{c.nombre}</strong>
                <span style={{ color: T.textFaint }}> · {c.descripcion ? "ya tiene descripción" : "sin descripción"}</span>
              </button>
            );
          })}
        </div>
      )}
      {tieneDescripcion && (
        <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: FS.etiqueta, color: T.text }}>
          <input type="checkbox" checked={reemplazar} onChange={(e) => setReemplazar(e.target.checked)} />
          Reemplazar la descripción actual de este insumo
        </label>
      )}
      {!textoValido && largo > 0 && <p style={{ margin: 0, fontSize: FS.etiqueta, color: "#dc2626" }}>La descripción debe tener entre 10 y 1000 caracteres.</p>}
      {error && <p role="alert" style={{ margin: 0, fontSize: FS.etiqueta, color: "#dc2626" }}>{error}</p>}
      <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", flexWrap: "wrap" }}>
        <button type="button" onClick={() => onEstado({ estado: "descartado" })} disabled={enviando}
          style={{ height: 34, padding: "0 14px", borderRadius: RADIUS.sm, border: `1px solid ${borde}`, background: "transparent", color: T.textFaint, fontWeight: 700, fontSize: FS.cuerpo, cursor: "pointer" }}>
          Descartar
        </button>
        <button type="button" onClick={guardar} disabled={!puedeGuardar}
          style={{ height: 34, padding: "0 14px", borderRadius: RADIUS.sm, border: "none", background: "#F47920", color: "#fff", fontWeight: 700, fontSize: FS.cuerpo, cursor: puedeGuardar ? "pointer" : "not-allowed", opacity: puedeGuardar ? 1 : 0.6 }}>
          {enviando ? "Guardando…" : "Guardar en el insumo"}
        </button>
      </div>
    </div>
  );
}

// Foto del problema: se reduce en el navegador (máx. 1280 px, JPEG) para que pese poco al enviarla.
const LADO_MAX_FOTO = 1280;
const MAX_ARCHIVO_FOTO = 10 * 1024 * 1024;
/** Copia un texto al portapapeles. Devuelve false si el navegador no lo permite. */
async function copiarTexto(texto) {
  try { await navigator.clipboard.writeText(texto); return true; } catch { return false; }
}

// Nota de cierre propuesta por el asistente: la persona la revisa y la copia al ticket. El asistente no guarda nada.
function TarjetaNota({ nota, T }) {
  const isDark = T.isDark;
  const borde = isDark ? "rgba(255,255,255,0.08)" : T.border;
  const fondo = isDark ? "#0f1117" : "#fafafa";
  const [copiada, setCopiada] = useState(false);
  const [error, setError] = useState("");
  const copiar = async () => {
    const ok = await copiarTexto(nota.nota);
    setCopiada(ok);
    setError(ok ? "" : "No se pudo copiar. Selecciona el texto y cópialo tú.");
  };
  return (
    <div role="group" aria-label="Nota de cierre propuesta" style={{ alignSelf: "stretch", padding: 12, borderRadius: RADIUS.card, border: `1px solid ${borde}`, background: fondo, display: "flex", flexDirection: "column", gap: 10 }}>
      <p style={{ margin: 0, fontSize: FS.cuerpo, fontWeight: 700, color: T.text }}>
        Nota de cierre propuesta · <span style={{ fontFamily: "monospace" }}>{nota.folio}</span>
      </p>
      <p style={{ margin: 0, fontSize: FS.cuerpo, color: T.text, whiteSpace: "pre-wrap" }}>{nota.nota}</p>
      <p style={{ margin: 0, fontSize: FS.etiqueta, color: T.textFaint }}>Revísala antes de guardarla en el ticket. El asistente no guarda nada.</p>
      {error && <p role="alert" style={{ margin: 0, fontSize: FS.etiqueta, color: "#dc2626" }}>{error}</p>}
      <div style={{ display: "flex", justifyContent: "flex-end" }}>
        <button type="button" onClick={copiar}
          style={{ height: 34, padding: "0 14px", borderRadius: RADIUS.sm, border: "none", background: "#F47920", color: "#fff", fontWeight: 700, fontSize: FS.cuerpo, cursor: "pointer", display: "flex", alignItems: "center", gap: 6 }}>
          <Copy size={14} /> {copiada ? "Copiada" : "Copiar nota"}
        </button>
      </div>
    </div>
  );
}

function reducirFoto(archivo) {
  return new Promise((resolve, reject) => {
    if (!/^image\/(jpeg|png|webp)$/.test(archivo.type)) return reject(new Error("La foto debe ser JPEG, PNG o WEBP."));
    if (archivo.size > MAX_ARCHIVO_FOTO) return reject(new Error("La foto pesa más de 10 MB."));
    const url = URL.createObjectURL(archivo);
    const img = new Image();
    img.onload = () => {
      const escala = Math.min(1, LADO_MAX_FOTO / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.width * escala);
      canvas.height = Math.round(img.height * escala);
      canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
      URL.revokeObjectURL(url);
      resolve({ mime: "image/jpeg", datos: dataUrl.split(",")[1], url: dataUrl });
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("No se pudo leer la foto.")); };
    img.src = url;
  });
}

// Odoo: Zoho Cliq no permite llenar el mensaje desde un enlace, así que se copia y se abre Cliq.
const CLIQ_URL = import.meta.env.VITE_CLIQ_URL || "https://cliq.zoho.com";
const mensajeOdoo = (pregunta) => {
  const nombre = getUsuario()?.nombre;
  return `Hola, necesito ayuda con Odoo: ${String(pregunta || "").trim()}.${nombre ? ` Soy ${nombre}.` : ""} ¿Me apoyas, por favor?`;
};
const abrirCliqOdoo = async (texto) => {
  try { await navigator.clipboard.writeText(texto); } catch { /* sin permiso: el texto queda visible para copiarlo a mano */ }
  window.open(CLIQ_URL, "_blank", "noopener");
};

export default function AsistentePasos({ T, onCrearReporte, onPedirInsumo, onVerInventario, onVerIncidencias, onVerManual, compacto = false }) {
  const isDark = T.isDark;
  const [mensajes, setMensajes] = useState([]);
  const [texto, setTexto] = useState("");
  const [foto, setFoto] = useState(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState("");
  const [puedeReintentar, setPuedeReintentar] = useState(false);
  const ultimaConsulta = useRef(null);
  const finRef = useRef(null);
  const inputFotoRef = useRef(null);
  const esAdmin = Number(getUsuario()?.id_rol) === 1;
  // Soporte técnico y administración ven sus atajos; el servidor confirma el perfil.
  const [soporte, setSoporte] = useState(false);
  useEffect(() => {
    let vigente = true;
    apiFetch("/api/asistente/perfil")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (vigente && d) setSoporte(Boolean(d.soporte)); })
      .catch(() => {});
    return () => { vigente = false; };
  }, []);
  const sugerencias = sugerenciasPara({ soporte: esAdmin || soporte, esAdmin });

  const borde = isDark ? "rgba(255,255,255,0.08)" : T.border;
  const superficie = isDark ? "#141720" : "#fff";
  // Desde 2 caracteres: un saludo ("hola") es válido; el servidor valida lo demás.
  const listo = (texto.trim().length >= 2 || Boolean(foto)) && !cargando;

  const elegirFoto = async (e) => {
    const archivo = e.target.files?.[0];
    e.target.value = "";
    if (!archivo) return;
    try {
      setFoto(await reducirFoto(archivo));
      setError("");
    } catch (err) {
      setError(err.message);
    }
  };

  // Envía el mensaje de la persona y consulta. El mensaje queda en la conversación aunque falle la respuesta.
  const enviar = (e) => {
    e?.preventDefault();
    if (!listo) return;
    const problema = texto.trim();
    const fotoEnviada = foto;
    // Contexto: los turnos anteriores, sin el mensaje que se está enviando.
    const datos = {
      problema,
      foto: fotoEnviada,
      historial: mensajes.slice(-TURNOS_ENVIADOS).map(m => ({
        rol: m.rol,
        texto: m.rol === "usuario" ? m.texto : m.pasos,
      })),
    };
    setMensajes(prev => [...prev, { rol: "usuario", texto: problema || "Te envié una foto.", foto: fotoEnviada?.url }]);
    setTexto("");
    setFoto(null);
    ejecutar(datos);
  };

  // Una consulta al servidor. El reintento reutiliza estos datos y no vuelve a escribir el mensaje.
  const ejecutar = async (datos) => {
    ultimaConsulta.current = datos;
    setCargando(true);
    setError("");
    setPuedeReintentar(false);
    try {
      mostrarRespuesta(await consultar(datos), datos.problema);
    } catch (err) {
      setError(err.message || "No se pudieron generar los pasos.");
      setPuedeReintentar(true);
    } finally {
      setCargando(false);
      setTimeout(() => finRef.current?.scrollIntoView({ block: "nearest" }), 0);
    }
  };

  const reintentar = () => {
    if (ultimaConsulta.current) ejecutar(ultimaConsulta.current);
  };

  // Llamada con tiempo límite. Los errores salen con un mensaje listo para la persona.
  const consultar = async (datos) => {
    const controlador = new AbortController();
    const limite = setTimeout(() => controlador.abort(), TIEMPO_MAX_MS);
    try {
      const r = await apiFetch("/api/asistente/pasos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          problema: datos.problema,
          historial: datos.historial,
          ...(datos.foto ? { imagen: { mime: datos.foto.mime, datos: datos.foto.datos } } : {}),
        }),
        signal: controlador.signal,
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(data.error || "No se pudieron generar los pasos.");
      return data;
    } catch (err) {
      if (err.name === "AbortError") throw new Error("El asistente tardó demasiado. Intenta de nuevo.");
      throw err;
    } finally {
      clearTimeout(limite);
    }
  };

  // Muestra la respuesta del servidor: una tarjeta según el tipo, o el texto de pasos.
  const mostrarRespuesta = (data, problema) => {
    if (data.tipo === "descripcion") {
      setMensajes(prev => [...prev, { rol: "asistente", pasos: `Descripción propuesta: ${data.borrador.nombre || "insumo"}`, descripcion: { ...data.borrador, candidatos: data.candidatos, estado: "pendiente" } }]);
      return;
    }
    if (data.tipo === "nota") {
      setMensajes(prev => [...prev, { rol: "asistente", pasos: `Nota de cierre propuesta: ${data.borrador.folio}`, nota: { ...data.borrador } }]);
      return;
    }
    if (data.tipo === "ticket") {
      setMensajes(prev => [...prev, { rol: "asistente", pasos: `Propuesta de ticket: ${data.borrador.titulo}`, ticket: { ...data.borrador, categorias: data.categorias, aviso: data.aviso, estado: "pendiente" } }]);
      return;
    }
    if (data.tipo === "solicitud") {
      const b = data.borrador;
      setMensajes(prev => [...prev, { rol: "asistente", pasos: `Propuesta de solicitud: ${b.insumos[0].nombre}`, solicitud: { ...b, id_empleado: data.id_empleado, estado: "pendiente" } }]);
      return;
    }
    if (data.tipo === "reabrir") {
      setMensajes(prev => [...prev, { rol: "asistente", pasos: `Reabrir el ticket ${data.borrador.folio_ticket}`, reabrir: { ...data.borrador, estado: "pendiente" } }]);
      return;
    }
    setMensajes(prev => [...prev, {
      rol: "asistente", pasos: data.pasos, pregunta: problema, generico: data.generico, informativa: Boolean(data.informativa), fuentes: data.fuentes || [], manuales: data.manuales || [], usaInventario: Boolean(data.usaInventario), usaCatalogo: Boolean(data.usaCatalogo), usaRegistros: Boolean(data.usaRegistros), destino: data.destino || "ninguno",
    }]);
  };

  const nuevaConversacion = () => {
    setMensajes([]);
    setFoto(null);
    setError("");
    setPuedeReintentar(false);
    ultimaConsulta.current = null;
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
              {m.foto && <img src={m.foto} alt="Foto enviada" style={{ display: "block", maxWidth: "100%", borderRadius: RADIUS.sm, marginBottom: m.texto ? 6 : 0 }} />}
              {m.texto}
            </div>
          ) : m.descripcion ? (
            <TarjetaDescripcion key={i} propuesta={m.descripcion} T={T}
              onEstado={(cambio) => setMensajes(prev => prev.map((x, j) => (j === i ? { ...x, descripcion: { ...x.descripcion, ...cambio } } : x)))} />
          ) : m.nota ? (
            <TarjetaNota key={i} nota={m.nota} T={T} />
          ) : m.ticket ? (
            <TarjetaTicket key={i} ticket={m.ticket} T={T}
              onEstado={(cambio) => setMensajes(prev => prev.map((x, j) => (j === i ? { ...x, ticket: { ...x.ticket, ...cambio } } : x)))} />
          ) : m.solicitud ? (
            <TarjetaSolicitud key={i} solicitud={m.solicitud} T={T}
              onEstado={(cambio) => setMensajes(prev => prev.map((x, j) => (j === i ? { ...x, solicitud: { ...x.solicitud, ...cambio } } : x)))} />
          ) : m.reabrir ? (
            <TarjetaReabrir key={i} reabrir={m.reabrir} T={T}
              onEstado={(cambio) => setMensajes(prev => prev.map((x, j) => (j === i ? { ...x, reabrir: { ...x.reabrir, ...cambio } } : x)))} />
          ) : (
            <div key={i} style={{ alignSelf: "stretch", padding: 12, borderRadius: RADIUS.card, border: `1px solid ${borde}`, background: isDark ? "#0f1117" : "#fafafa" }}>
              <RespuestaFormateada texto={m.pasos || ""} T={T} />
              <p style={{ margin: "10px 0 0", fontSize: FS.etiqueta, color: T.textFaint }}>
                {m.usaRegistros
                  ? "Basado en tus tickets y solicitudes."
                  : m.usaCatalogo
                  ? "Basado en el catálogo de insumos."
                  : m.usaInventario
                  ? "Basado en el inventario actual."
                  : m.informativa
                    ? "Respuesta general: no es un procedimiento aprobado."
                  : m.generico
                    ? "No hay un procedimiento aprobado para esto."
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
                if (m.destino === "odoo") {
                  const texto = mensajeOdoo(m.pregunta);
                  return (
                    <>
                      <div style={{ marginTop: 10, padding: "8px 12px", borderRadius: RADIUS.sm, background: isDark ? "#0f1117" : "#fff", border: `1px dashed ${borde}` }}>
                        <div style={{ fontSize: FS.etiqueta, fontWeight: 700, color: T.textFaint, marginBottom: 4 }}>Mensaje listo para Zoho Cliq</div>
                        <div style={{ fontSize: FS.cuerpo, color: T.text, whiteSpace: "pre-wrap" }}>{texto}</div>
                      </div>
                      <button type="button" onClick={() => abrirCliqOdoo(texto)}
                        style={{ marginTop: 10, height: 34, padding: "0 14px", borderRadius: RADIUS.sm, border: `1px solid ${borde}`, background: "transparent", color: T.text, fontWeight: 700, fontSize: FS.cuerpo, cursor: "pointer" }}>
                        Copiar y abrir Zoho Cliq
                      </button>
                    </>
                  );
                }
                const accion = m.informativa ? null : m.destino === "insumo" && onPedirInsumo
                  ? { texto: "Pedir este insumo", fn: onPedirInsumo }
                  : onCrearReporte
                    ? { texto: m.destino === "ticket" ? "Hacer reporte" : "No funcionó: hacer reporte", fn: onCrearReporte }
                    : m.destino === "insumo" && onVerInventario
                      ? { texto: "Ver inventario", fn: onVerInventario }
                      : m.destino === "ticket" && onVerIncidencias
                        ? { texto: "Ver incidencias", fn: onVerIncidencias }
                        : null;
                return accion ? (
                  <>
                  {m.destino === "insumo" && onPedirInsumo && (
                    <div style={{ marginTop: 10, padding: "8px 12px", borderRadius: RADIUS.sm, background: isDark ? "#0f1117" : "#fff", border: `1px dashed ${borde}` }}>
                      <div style={{ fontSize: FS.etiqueta, fontWeight: 700, color: T.textFaint, marginBottom: 4 }}>Cómo pedirlo</div>
                      <ol style={{ margin: 0, paddingLeft: 18, fontSize: FS.etiqueta, color: T.text, lineHeight: 1.6 }}>
                        <li>Abre Gestión de Insumos en el menú.</li>
                        <li>Ve a la pestaña «Nueva Solicitud».</li>
                        <li>Elige el insumo, la cantidad y la prioridad, y envía.</li>
                      </ol>
                    </div>
                  )}
                  <button type="button" onClick={accion.fn}
                    style={{ marginTop: 10, height: 34, padding: "0 14px", borderRadius: RADIUS.sm, border: `1px solid ${borde}`, background: "transparent", color: T.text, fontWeight: 700, fontSize: FS.cuerpo, cursor: "pointer" }}>
                    {accion.texto}
                  </button>
                  </>
                ) : null;
              })()}
            </div>
          ))}
          {cargando && <p style={{ margin: 0, fontSize: FS.etiqueta, color: T.textFaint }}>Buscando pasos…</p>}
          <div ref={finRef} />
        </div>
      )}

      {error && (
        <div role="alert" style={{ margin: "0 0 10px", padding: "10px 12px", borderRadius: RADIUS.sm, background: "#fee2e2", color: "#991b1b", fontSize: FS.cuerpo, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
          <span>{error}</span>
          {puedeReintentar && (
            <button type="button" onClick={reintentar} disabled={cargando}
              style={{ height: 30, padding: "0 12px", borderRadius: RADIUS.sm, border: "1px solid #991b1b", background: "transparent", color: "#991b1b", fontWeight: 700, fontSize: FS.etiqueta, cursor: "pointer" }}>
              Reintentar
            </button>
          )}
        </div>
      )}

      {mensajes.length === 0 && !cargando && (
        <div role="group" aria-label="Sugerencias" style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 8 }}>
          {sugerencias.map((s) => (
            <button key={s.etiqueta} type="button" onClick={() => setTexto(s.texto)}
              style={{ height: 30, padding: "0 12px", borderRadius: 999, border: `1px solid ${borde}`, background: isDark ? "#0f1117" : "#fff", color: T.text, fontSize: FS.etiqueta, fontWeight: 600, cursor: "pointer" }}>
              {s.etiqueta}
            </button>
          ))}
        </div>
      )}
      {foto && (
        <div style={{ display: "flex", alignItems: "center", gap: 8, alignSelf: "flex-start", padding: 6, borderRadius: RADIUS.sm, border: `1px solid ${borde}` }}>
          <img src={foto.url} alt="Foto lista para enviar" style={{ width: 56, height: 56, objectFit: "cover", borderRadius: RADIUS.sm }} />
          <span style={{ fontSize: FS.etiqueta, color: T.textFaint, maxWidth: 200 }}>Evita fotos con datos personales.</span>
          <button type="button" onClick={() => setFoto(null)} aria-label="Quitar foto"
            style={{ width: 28, height: 28, display: "flex", alignItems: "center", justifyContent: "center", border: "none", background: "transparent", color: T.textFaint, cursor: "pointer" }}>
            <X size={14} />
          </button>
        </div>
      )}
      <form onSubmit={enviar}style={{ background: superficie, border: `1px solid ${borde}`, borderRadius: RADIUS.lg, padding: 12, display: "flex", flexDirection: "column", gap: 8 }}>
        <label htmlFor="asistente-problema" style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)" }}>
          Describe tu problema
        </label>
        <textarea id="asistente-problema" value={texto} onChange={e => setTexto(e.target.value.slice(0, MAX))} onKeyDown={onTecla}
          rows={2} placeholder={mensajes.length ? "Escribe el seguimiento, por ejemplo: sigue sin funcionar" : esAdmin ? "Ejemplo: ¿cómo reinicio la impresora de recepción? o: ¿qué tóner hay?" : "Ejemplo: la impresora de recepción no imprime, o: crea un ticket de la impresora"}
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
          <input ref={inputFotoRef} type="file" accept="image/jpeg,image/png,image/webp" onChange={elegirFoto} style={{ display: "none" }} />
          <button type="button" onClick={() => inputFotoRef.current?.click()} disabled={cargando} aria-label="Adjuntar foto" title="Adjuntar foto del equipo, la pantalla o la etiqueta"
            style={{ height: 38, width: 38, borderRadius: RADIUS.sm, border: `1px solid ${borde}`, background: "transparent", color: T.textFaint, display: "flex", alignItems: "center", justifyContent: "center", cursor: cargando ? "wait" : "pointer" }}>
            <Camera size={18} />
          </button>
          <button type="submit" disabled={!listo}
            style={{ height: 38, padding: "0 18px", borderRadius: RADIUS.sm, border: "none", background: "#F47920", color: "#fff", fontWeight: 700, fontSize: FS.cuerpo, cursor: cargando ? "wait" : "pointer", opacity: listo ? 1 : 0.6 }}>
            {cargando ? "Buscando pasos…" : mensajes.length ? "Enviar" : "Dame los pasos"}
          </button>
        </div>
      </form>
    </section>
  );
}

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

// Atajos de la conversación vacía: rellenan el mensaje para que la persona solo complete los datos.
const SUGERENCIAS = [
  { etiqueta: "Crear un ticket", texto: "crea un ticket: " },
  { etiqueta: "Pedir un insumo", texto: "necesito 1 " },
  { etiqueta: "¿Qué insumos hay?", texto: "¿qué tóner hay?" },
  { etiqueta: "Estado de mis tickets", texto: "¿en qué va mi ticket?" },
];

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

const PRIORIDADES_TICKET = ["Urgente", "Alta", "Media", "Baja"];

// Propuesta de ticket: la persona revisa y confirma. Nada se crea sin el botón.
function TarjetaTicket({ ticket, T, onEstado }) {
  const isDark = T.isDark;
  const borde = isDark ? "rgba(255,255,255,0.08)" : T.border;
  const fondo = isDark ? "#0f1117" : "#fafafa";
  const [titulo, setTitulo] = useState(ticket.titulo);
  const [prioridad, setPrioridad] = useState(ticket.prioridad);
  const [categoria, setCategoria] = useState(ticket.id_categoria ? String(ticket.id_categoria) : "");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");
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
      {solicitud.insumos.length > 1 && (
        <label style={etiqueta}>Insumo (hay varias opciones)
          <select value={indice} onChange={e => elegirInsumo(Number(e.target.value))} style={campo}>
            {solicitud.insumos.map((i, n) => (
              <option key={i.id_insumo} value={n}>{i.nombre}</option>
            ))}
          </select>
        </label>
      )}
      <div style={{ fontSize: FS.cuerpo, color: T.text }}>
        <strong>{insumo.nombre}</strong>
        {(insumo.marca || insumo.modelo) && <span style={{ color: T.textFaint }}> · {[insumo.marca, insumo.modelo].filter(Boolean).join(" ")}</span>}
      </div>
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
      if (data.tipo === "ticket") {
        setMensajes(prev => [...prev, { rol: "asistente", pasos: `Propuesta de ticket: ${data.borrador.titulo}`, ticket: { ...data.borrador, categorias: data.categorias, aviso: data.aviso, estado: "pendiente" } }]);
        return;
      }
      if (data.tipo === "solicitud") {
        const b = data.borrador;
        setMensajes(prev => [...prev, { rol: "asistente", pasos: `Propuesta de solicitud: ${b.insumos[0].nombre}`, solicitud: { ...b, id_empleado: data.id_empleado, estado: "pendiente" } }]);
        return;
      }
      setMensajes(prev => [...prev, {
        rol: "asistente", pasos: data.pasos, generico: data.generico, fuentes: data.fuentes || [], manuales: data.manuales || [], usaInventario: Boolean(data.usaInventario), usaCatalogo: Boolean(data.usaCatalogo), usaRegistros: Boolean(data.usaRegistros), destino: data.destino || "ninguno",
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
          ) : m.ticket ? (
            <TarjetaTicket key={i} ticket={m.ticket} T={T}
              onEstado={(cambio) => setMensajes(prev => prev.map((x, j) => (j === i ? { ...x, ticket: { ...x.ticket, ...cambio } } : x)))} />
          ) : m.solicitud ? (
            <TarjetaSolicitud key={i} solicitud={m.solicitud} T={T}
              onEstado={(cambio) => setMensajes(prev => prev.map((x, j) => (j === i ? { ...x, solicitud: { ...x.solicitud, ...cambio } } : x)))} />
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

      {mensajes.length === 0 && !cargando && (
        <div role="group" aria-label="Sugerencias" style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 8 }}>
          {SUGERENCIAS.map((s) => (
            <button key={s.etiqueta} type="button" onClick={() => setTexto(s.texto)}
              style={{ height: 30, padding: "0 12px", borderRadius: 999, border: `1px solid ${borde}`, background: isDark ? "#0f1117" : "#fff", color: T.text, fontSize: FS.etiqueta, fontWeight: 600, cursor: "pointer" }}>
              {s.etiqueta}
            </button>
          ))}
        </div>
      )}
      <form onSubmit={enviar}style={{ background: superficie, border: `1px solid ${borde}`, borderRadius: RADIUS.lg, padding: 12, display: "flex", flexDirection: "column", gap: 8 }}>
        <label htmlFor="asistente-problema" style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)" }}>
          Describe tu problema
        </label>
        <textarea id="asistente-problema" value={texto} onChange={e => setTexto(e.target.value.slice(0, MAX))} onKeyDown={onTecla}
          rows={2} placeholder={mensajes.length ? "Escribe el seguimiento, por ejemplo: sigue sin funcionar" : "Ejemplo: la impresora de recepción no imprime, o: crea un ticket de la impresora"}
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

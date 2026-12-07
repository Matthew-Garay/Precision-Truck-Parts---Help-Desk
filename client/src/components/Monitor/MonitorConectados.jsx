/**
 * MonitorConectados.jsx — Quién está conectado ahora: persona, rol y área,
 * IP, navegador y equipo, desde cuándo, última actividad y pestañas abiertas.
 * Muestra 10 y un botón para ver el resto en la misma tabla.
 *
 * @module client/components/Monitor/MonitorConectados
 */
import { useState } from "react";
import { Monitor, Smartphone, Users } from "lucide-react";
import { Panel, Estado } from "./MonitorPrimitivos.jsx";
import { Chispa } from "./Graficas.jsx";
import { AVISO, OK, hace } from "./monitor-utils.js";
import { FS } from "../../utils/tipografia.js";

const PALETA = ["#F47920", "#2563eb", "#7c3aed", "#0f766e", "#be185d", "#4d7c0f", "#b45309", "#475569"];
const iniciales = (n = "") => n.split(/\s+/).filter(Boolean).slice(0, 2).map(p => p[0]).join("").toUpperCase();
const INACTIVO_MS = 15 * 60 * 1000;

export default function MonitorConectados({ T, conectados, historial, ahora }) {
  const [todos, setTodos] = useState(false);
  const lista = conectados ?? [];
  const visibles = todos ? lista : lista.slice(0, 10);
  const pestanas = lista.reduce((t, c) => t + (c.pestanas ?? 0), 0);
  const admins = lista.filter(c => c.rol === "Administrador").length;
  const celda = { padding: "7px 10px", fontSize: FS.cuerpo, whiteSpace: "nowrap", borderBottom: `1px solid ${T.border}` };
  const th = { ...celda, fontSize: FS.etiqueta, fontWeight: 700, color: T.textMuted, textAlign: "left", background: T.surfaceAlt };

  const acciones = (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 10 }}>
      <span style={{ fontSize: FS.secundario, color: T.textMuted }}>
        {lista.length} {lista.length === 1 ? "persona" : "personas"} · {pestanas} {pestanas === 1 ? "pestaña" : "pestañas"} · {admins} admin
      </span>
      <span className="mon-ocultar-movil" style={{ width: 90 }}><Chispa T={T} valores={(historial ?? []).map(m => m.en_linea)} color={T.orange} alto={18} etiqueta="Personas en línea" /></span>
    </span>
  );

  return (
    <Panel T={T} titulo="Conectados ahora" icono={<Users size={15} />} acento={T.orange} cuerpo={{ padding: 0 }}
      acciones={acciones} hayDatos={lista.length > 0} vacio="Nadie tiene el sistema abierto en este momento">
      <div className="mon-tabla-wrap">
        <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 760 }}>
          <thead>
            <tr>
              <th style={th}>Persona</th><th style={th}>Rol · Área</th><th style={th}>IP</th><th style={th}>Equipo</th>
              <th style={th}>Conectado desde</th><th style={th}>Última actividad</th><th style={{ ...th, textAlign: "right" }}>Pestañas</th>
            </tr>
          </thead>
          <tbody>
            {visibles.map(c => {
              const ult = c.ultima_actividad ? new Date(c.ultima_actividad).getTime() : null;
              const inactivo = !ult || ahora - ult > INACTIVO_MS;
              const Equipo = c.agente?.movil ? Smartphone : Monitor;
              return (
                <tr key={c.id_empleado}>
                  <td style={celda}>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                      <span aria-hidden="true" style={{ position: "relative", width: 24, height: 24, borderRadius: "50%", display: "inline-flex", alignItems: "center", justifyContent: "center",
                        background: PALETA[c.id_empleado % PALETA.length], color: "#fff", fontSize: FS.etiqueta, fontWeight: 800 }}>
                        {iniciales(c.nombre)}
                        <i style={{ position: "absolute", right: -1, bottom: -1, width: 8, height: 8, borderRadius: "50%", background: inactivo ? AVISO : OK, border: `2px solid ${T.surface}` }} />
                      </span>
                      <b style={{ color: T.text }}>{c.nombre}</b>
                    </span>
                  </td>
                  <td style={celda}>
                    <Estado T={T} nivel={c.rol === "Administrador" ? "aviso" : "neutro"}>{c.rol === "Administrador" ? "Admin" : "Usuario"}</Estado>
                    <span style={{ marginLeft: 6, color: T.textMuted }}>{[c.departamento, c.sucursal].filter(Boolean).join(" · ") || "—"}</span>
                  </td>
                  <td style={{ ...celda, fontVariantNumeric: "tabular-nums" }}>{(c.ips ?? []).join(", ") || "—"}</td>
                  <td style={celda}>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 5, color: T.text }}>
                      <Equipo size={14} aria-hidden="true" style={{ color: T.textMuted }} />{c.agente?.navegador} · {c.agente?.sistema}
                    </span>
                  </td>
                  <td style={{ ...celda, color: T.textMuted }}>
                    {c.desde ? `${new Date(c.desde).toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit" })} · ${hace(c.desde, ahora).replace("hace ", "")}` : "—"}
                  </td>
                  <td style={{ ...celda, color: inactivo ? AVISO : T.textMuted, fontWeight: inactivo ? 700 : 400 }}>
                    {ult ? (ahora - ult < 60000 ? "ahora" : hace(c.ultima_actividad, ahora)) : "sin actividad"}
                  </td>
                  <td style={{ ...celda, textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{c.pestanas}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {lista.length > 10 && (
        <button type="button" onClick={() => setTodos(t => !t)}
          style={{ margin: 8, alignSelf: "center", padding: "5px 14px", borderRadius: 6, border: `1px solid ${T.border}`, background: "transparent", color: T.orange, fontWeight: 700, fontSize: FS.secundario, cursor: "pointer" }}>
          {todos ? "Ver menos" : `Ver todos (${lista.length})`}
        </button>
      )}
    </Panel>
  );
}

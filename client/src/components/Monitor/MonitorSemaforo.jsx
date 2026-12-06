/**
 * MonitorSemaforo.jsx — Franja con el estado de 8 piezas del servidor:
 * MySQL, API, tiempo real, correo, Zoho, almacenamiento, respaldo y HTTPS.
 * Cada celda lleva su icono, una barra de color arriba y el dato clave; el
 * texto dice el estado, el color solo lo refuerza.
 *
 * @module client/components/Monitor/MonitorSemaforo
 */
import { Database, Globe, HardDrive, History, Lock, Mail, Radio, Server } from "lucide-react";
import { OK, AVISO, ERROR, NEUTRO } from "./monitor-utils.js";
import { FS } from "../../utils/tipografia.js";

const COLOR = { ok: OK, aviso: AVISO, critico: ERROR, neutro: NEUTRO };

/** Nivel y texto de un servicio medido en el servidor. */
function deServicio(s, extra) {
  if (!s) return { nivel: "neutro", valor: "Sin dato" };
  if (s.estado === "error") return { nivel: "critico", valor: "Con falla" };
  if (s.estado === "desactivado") return { nivel: "neutro", valor: "Desactivado" };
  return { nivel: "ok", valor: extra ?? `${s.ms} ms` };
}

export function celdasSemaforo(sistema) {
  const srv = Object.fromEntries((sistema?.servicios ?? []).map(s => [s.clave, s]));
  const my = sistema?.mysql && !sistema.mysql.error ? sistema.mysql : null;
  const alertas = sistema?.alertas ?? [];
  const r = sistema?.respaldo && !sistema.respaldo.error ? sistema.respaldo : null;
  const correo = deServicio(srv.correo);
  if (correo.nivel === "ok" && srv.correo.ms > 500) Object.assign(correo, { nivel: "aviso", valor: `${srv.correo.ms} ms · lento` });
  const http = sistema?.http;
  return [
    { clave: "mysql", nombre: "MySQL", Icono: Database, ...deServicio(srv.base_datos, my ? `${srv.base_datos?.ms} ms · ${my.activas ?? 0}/${my.limite ?? "?"} conex.` : undefined) },
    { clave: "api", nombre: "API", Icono: Server, nivel: alertas.some(a => a.clave === "5xx" || a.clave === "loop") ? "aviso" : "ok",
      valor: http?.tiempo_promedio_ms != null ? `medio ${http.tiempo_promedio_ms} ms` : "Sin peticiones" },
    { clave: "tiempo_real", nombre: "Tiempo real", Icono: Radio, ...deServicio(srv.tiempo_real, `${sistema?.conectados?.length ?? 0} en línea`) },
    { clave: "correo", nombre: "Correo", Icono: Mail, ...correo },
    { clave: "zoho", nombre: "Zoho", Icono: Globe, ...deServicio(srv.zoho) },
    { clave: "storage", nombre: "Archivos", Icono: HardDrive, ...deServicio(srv.almacenamiento, "Escribible") },
    { clave: "respaldo", nombre: "Respaldo", Icono: History,
      nivel: !r ? "neutro" : r.estado === "sin_respaldo" ? "critico" : r.estado === "atrasado" || r.mismo_disco ? "aviso" : "ok",
      valor: !r ? "Sin dato" : r.estado === "sin_respaldo" ? "Sin respaldos" : r.horas >= 48 ? `hace ${Math.floor(r.horas / 24)} d` : `hace ${r.horas} h` },
    { clave: "https", nombre: "HTTPS", Icono: Lock, nivel: sistema?.seguridad?.https ? "ok" : "neutro", valor: sistema?.seguridad?.https ? "Activo" : "No activo" },
  ];
}

export default function MonitorSemaforo({ T, sistema }) {
  return (
    <div className="mon-sem" role="list" aria-label="Estado de los servicios"
      style={{ background: T.surface, borderBottom: `1px solid ${T.border}` }}>
      {celdasSemaforo(sistema).map(({ clave, nombre, Icono, nivel, valor }) => (
        <div key={clave} role="listitem" style={{ position: "relative", padding: "9px 12px 8px", borderRight: `1px solid ${T.border}`, borderBottom: `1px solid ${T.border}`, minWidth: 0 }}>
          <span aria-hidden="true" style={{ position: "absolute", inset: "0 0 auto 0", height: 3, background: COLOR[nivel] }} />
          <span style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 700, fontSize: FS.cuerpo, color: T.text }}>
            <Icono size={14} aria-hidden="true" style={{ color: T.textMuted, flexShrink: 0 }} />{nombre}
          </span>
          <span className="mon-texto" style={{ display: "block", marginTop: 2, fontSize: FS.secundario, fontVariantNumeric: "tabular-nums",
            color: nivel === "ok" || nivel === "neutro" ? T.textMuted : COLOR[nivel], fontWeight: nivel === "ok" ? 500 : 700 }}>{valor}</span>
        </div>
      ))}
    </div>
  );
}

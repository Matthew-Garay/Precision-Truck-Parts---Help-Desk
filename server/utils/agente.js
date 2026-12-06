/**
 * agente.js — Datos de las conexiones en vivo para "Conectados ahora" del monitor:
 * navegador y sistema (del user-agent), IP real del socket y agrupación por persona.
 *
 * @module server/utils/agente
 */

// El orden importa: Edge y Opera también dicen "Chrome"; Chrome también dice "Safari".
const NAVEGADORES = [[/Edg\/(\d+)/, "Edge"], [/OPR\/(\d+)/, "Opera"], [/Firefox\/(\d+)/, "Firefox"], [/Chrome\/(\d+)/, "Chrome"], [/Version\/(\d+).*Safari/, "Safari"]];
const SISTEMAS = [[/iPhone/, "iPhone"], [/iPad/, "iPad"], [/Android/, "Android"], [/Windows/, "Windows"], [/Mac OS X/, "macOS"], [/Linux/, "Linux"]];

/** { navegador: "Chrome 131", sistema: "Windows", movil: false }; desconocido → "Otro". */
export function leerAgente(ua = "") {
  const s = String(ua);
  const nav = NAVEGADORES.find(([re]) => re.test(s));
  const sis = SISTEMAS.find(([re]) => re.test(s));
  return {
    navegador: nav ? `${nav[1]} ${s.match(nav[0])[1]}` : "Otro",
    sistema: sis ? sis[1] : "Otro",
    movil: /Mobile|iPhone|Android/.test(s),
  };
}

const LOOPBACK = new Set(["127.0.0.1", "::1"]);
const limpiarIp = (ip) => String(ip ?? "").trim().replace(/^::ffff:/, "");

/** IP del cliente: X-Forwarded-For solo si la conexión viene del propio equipo (Caddy o Vite). */
export function ipDeSocket(socket) {
  const directa = limpiarIp(socket?.handshake?.address);
  const reenviada = socket?.handshake?.headers?.["x-forwarded-for"];
  if (LOOPBACK.has(directa) && reenviada) return limpiarIp(String(reenviada).split(",")[0]);
  return directa;
}

/** Una fila por empleado: IPs distintas, pestañas (sockets), conexión más antigua y agente. */
export function agruparSockets(sockets) {
  const porEmpleado = new Map();
  for (const s of sockets) {
    const id = s?.data?.usuario?.id_empleado;
    if (!id) continue;
    const fila = porEmpleado.get(id) ?? { id_empleado: id, ips: [], pestanas: 0, desde: null, agente: leerAgente(s.handshake?.headers?.["user-agent"]) };
    const ip = ipDeSocket(s);
    if (ip && !fila.ips.includes(ip)) fila.ips.push(ip);
    fila.pestanas += 1;
    const t = s.handshake?.time;
    if (t && (!fila.desde || new Date(t) < new Date(fila.desde))) fila.desde = t;
    porEmpleado.set(id, fila);
  }
  return [...porEmpleado.values()];
}

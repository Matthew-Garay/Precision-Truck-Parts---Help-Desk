/**
 * MonitorRedSeguridad.jsx — Red y seguridad del servidor: dirección en la red,
 * interfaces, HTTPS, bloqueos por exceso de intentos, IPs distintas del día e
 * inicios de sesión fallidos.
 *
 * @module client/components/Monitor/MonitorRedSeguridad
 */
import { Wifi } from "lucide-react";
import { Panel, Dato, Estado } from "./MonitorPrimitivos.jsx";

export default function MonitorRedSeguridad({ T, sistema }) {
  const s = sistema?.seguridad;
  return (
    <Panel T={T} titulo="Red y seguridad" icono={<Wifi size={15} />} hayDatos={Boolean(s)} vacio="Esperando la primera medición" cuerpo={{ padding: "6px 12px", gap: 0 }}>
      {s && (
        <>
          <Dato T={T} etiqueta="Dirección en la red" valor={s.url?.replace(/^https?:\/\//, "") ?? "—"} />
          <Dato T={T} etiqueta="Interfaces" valor={(s.interfaces ?? []).map(i => i.nombre).join(" · ") || "—"} />
          <Dato T={T} etiqueta="HTTPS" valor={<Estado T={T} nivel={s.https ? "ok" : "neutro"}>{s.https ? "Activo" : "No activo"}</Estado>} />
          <Dato T={T} etiqueta="Inicios fallidos hoy" valor={sistema.fallidos?.hoy ?? 0} />
          <Dato T={T} etiqueta="Bloqueos por exceso de intentos" valor={s.bloqueos_429_hoy} />
          <Dato T={T} etiqueta="IPs distintas hoy" valor={s.ips_distintas_hoy} />
        </>
      )}
    </Panel>
  );
}

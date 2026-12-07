/**
 * MonitorAccesos.jsx — Inicios de sesión de hoy por hora (de 7 a 20 h) y los
 * intentos fallidos más recientes con su IP y el correo enmascarado.
 *
 * @module client/components/Monitor/MonitorAccesos
 */
import { KeyRound } from "lucide-react";
import { Panel, Dato } from "./MonitorPrimitivos.jsx";
import { Barras } from "./Graficas.jsx";
import { ERROR } from "./monitor-utils.js";
import { FS } from "../../utils/tipografia.js";

const DESDE = 7, HASTA = 20;

export default function MonitorAccesos({ T, accesos, fallidos }) {
  const porHora = accesos?.por_hora?.slice(DESDE, HASTA + 1) ?? [];
  const recientes = fallidos?.recientes ?? [];
  const acciones = (
    <span style={{ fontSize: FS.secundario, color: T.textMuted }}>
      {accesos?.total ?? 0} entradas · <b style={{ color: fallidos?.hoy ? ERROR : T.textMuted }}>{fallidos?.hoy ?? 0} fallidos</b>
    </span>
  );
  return (
    <Panel T={T} titulo="Accesos de hoy" icono={<KeyRound size={15} />} acciones={acciones} error={accesos?.error}>
      <Barras T={T} valores={porHora} color={T.orange} etiqueta="Inicios de sesión por hora"
        etiquetasX={[`${String(DESDE).padStart(2, "0")} h`, "", "", `${HASTA} h`]} />
      <p style={{ margin: "6px 0 0", fontSize: FS.secundario, fontWeight: 700, color: T.textMuted }}>Intentos fallidos</p>
      {recientes.length === 0
        ? <p style={{ margin: 0, fontSize: FS.secundario, color: T.textFaint }}>Ninguno hoy.</p>
        : recientes.slice(0, 5).map(f => (
            <Dato key={`${f.ip}-${f.correo}`} T={T} etiqueta={`${f.correo} · ${f.ip}`}
              valor={`${new Date(f.hora).toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit" })} · ${f.intentos} ${f.intentos === 1 ? "vez" : "veces"}`} />
          ))}
    </Panel>
  );
}

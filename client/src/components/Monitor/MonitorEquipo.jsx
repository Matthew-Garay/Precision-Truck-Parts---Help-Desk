/**
 * MonitorEquipo.jsx — Ficha del equipo: CPU con historial, uso por núcleo,
 * RAM con historial y cada disco con su espacio libre.
 *
 * @module client/components/Monitor/MonitorEquipo
 */
import { Cpu } from "lucide-react";
import { Panel, Fila, Estado, Medidor, nivelPct } from "./MonitorPrimitivos.jsx";
import { Chispa } from "./Graficas.jsx";
import { AZUL, OK, AVISO, ERROR, duracion } from "./monitor-utils.js";
import { FS } from "../../utils/tipografia.js";

const TEXTO = { ok: "normal", aviso: "alto", critico: "crítico", neutro: "—" };
const COLOR = { ok: OK, aviso: AVISO, critico: ERROR, neutro: "#94a3b8" };

export default function MonitorEquipo({ T, sistema, historial }) {
  const r = sistema?.recursos && !sistema.recursos.error ? sistema.recursos : null;
  const cpu = sistema?.cpu;
  const m = historial ?? [];
  const nivelCpu = nivelPct(cpu?.total_pct);
  const nivelRam = nivelPct(r?.ram?.usada_pct, 85, 90);
  const ramUsada = r?.ram ? Math.round((r.ram.total_gb * r.ram.usada_pct) / 10) / 10 : null;
  const acciones = r && (
    <span style={{ fontSize: FS.secundario, color: T.textMuted }}>
      Encendido {duracion(r.uptime_equipo_s)}{sistema?.host?.zona_horaria ? ` · ${sistema.host.zona_horaria}` : ""}
    </span>
  );

  return (
    <Panel T={T} titulo={`Equipo${sistema?.host?.hostname ? ` · ${sistema.host.hostname}` : ""}`} icono={<Cpu size={15} />}
      cuerpo={{ padding: 0 }} acciones={acciones} error={sistema?.recursos?.error}
      hayDatos={Boolean(r)} vacio="Esperando la primera medición del equipo">
      {r && (
        <>
          <Fila T={T} etiqueta={`CPU · ${cpu?.nucleos?.length ?? r.cpus} núcleos`}
            grafica={<Chispa T={T} valores={m.map(x => x.cpu_pct)} color={T.orange} max={100} etiqueta="CPU" unidad="%" />}
            valor={`${cpu?.total_pct ?? "—"} %${cpu?.mhz ? ` · ${(cpu.mhz / 1000).toFixed(1)} GHz` : ""}`}
            estado={<Estado T={T} nivel={nivelCpu}>{TEXTO[nivelCpu]}</Estado>} />
          {cpu?.nucleos?.length > 0 && (
            <Fila T={T} etiqueta="Por núcleo"
              grafica={
                <div role="img" aria-label={`Uso por núcleo: ${cpu.nucleos.map(n => `${n ?? 0} %`).join(", ")}`}
                  style={{ display: "grid", gridTemplateColumns: `repeat(${cpu.nucleos.length}, 1fr)`, gap: 3, alignItems: "end", height: 24 }}>
                  {cpu.nucleos.map((n, i) => (
                    <span key={i} title={`Núcleo ${i + 1}: ${n ?? 0} %`}
                      style={{ height: `${Math.max(6, n ?? 0)}%`, background: COLOR[nivelPct(n)] === OK ? T.orange : COLOR[nivelPct(n)], opacity: 0.85, borderRadius: "2px 2px 0 0" }} />
                  ))}
                </div>
              }
              valor={`máx ${Math.max(...cpu.nucleos.map(n => n ?? 0))} %`} />
          )}
          {r.ram && (
            <Fila T={T} etiqueta="Memoria RAM"
              grafica={<Chispa T={T} valores={m.map(x => x.ram_pct)} color={AZUL} max={100} etiqueta="RAM" unidad="%" />}
              valor={`${ramUsada} / ${r.ram.total_gb} GB`}
              estado={<Estado T={T} nivel={nivelRam}>{r.ram.usada_pct} %</Estado>} />
          )}
          {(sistema?.discos ?? []).map(d => {
            const n = nivelPct(d.usado_pct);
            return (
              <Fila key={d.ruta} T={T} etiqueta={`Disco ${d.etiqueta}${d.es_datos ? " (HelpDesk)" : " (sistema)"}`}
                grafica={<Medidor T={T} pct={d.usado_pct} color={COLOR[n]} />}
                valor={`${d.libre_gb} de ${d.total_gb} GB libres`}
                estado={<Estado T={T} nivel={n}>{d.usado_pct} %</Estado>} />
            );
          })}
        </>
      )}
    </Panel>
  );
}

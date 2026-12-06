/**
 * monitor-alertas.js — Reglas de "Requiere atención" del monitor del servidor.
 *
 * Un solo lugar con los umbrales; el cliente solo pinta la lista. Cada alerta
 * explica el problema en una frase. Las secciones con { error } se ignoran.
 *
 * @module server/services/monitor-alertas
 */

const UMBRAL = { discoAviso: 85, discoCritico: 90, ram: 90, correoMs: 500, fallidos: 3, loopMs: 100 };

const textoHoras = (h) => (h >= 48 ? `${Math.floor(h / 24)} días` : `${h} h`);
const sinError = (x) => (x && !x.error ? x : null);

/**
 * @param {object} e Estado del sistema: servicios, recursos, discos, respaldo,
 *   ultima (muestra del historial), fallidos_por_ip (Map) y errores_5xx_hora.
 * @returns {{ nivel: "critico"|"aviso", clave: string, titulo: string, detalle: string }[]}
 */
export function calcularAlertas(e = {}) {
  const a = [];
  const add = (nivel, clave, titulo, detalle) => a.push({ nivel, clave, titulo, detalle });

  for (const s of Array.isArray(e.servicios) ? e.servicios : []) {
    if (s.estado === "error") add("critico", `servicio:${s.clave}`, `${s.nombre} con falla`, s.detalle || "No responde.");
    else if (s.clave === "correo" && s.estado === "ok" && s.ms > UMBRAL.correoMs)
      add("aviso", "correo:lento", "Correo lento", `El servidor de correo responde en ${s.ms} ms.`);
  }

  const resp = sinError(e.respaldo);
  if (resp?.estado === "sin_respaldo") add("critico", "respaldo", "No hay respaldos", "No se encontró ninguna copia de la base de datos.");
  else if (resp && (resp.estado === "atrasado" || resp.mismo_disco)) {
    const partes = [];
    if (resp.estado === "atrasado") partes.push(`Último hace ${textoHoras(resp.horas)}`);
    if (resp.mismo_disco) partes.push("está en el mismo disco que los datos");
    add("aviso", "respaldo", resp.estado === "atrasado" ? "Respaldo atrasado" : "Respaldo en el mismo disco", `${partes.join(", ")}.`);
  }

  for (const d of Array.isArray(e.discos) ? e.discos : []) {
    if (d.usado_pct >= UMBRAL.discoCritico) add("critico", `disco:${d.etiqueta}`, `Disco ${d.etiqueta} casi lleno`, `Está al ${d.usado_pct} %; quedan ${d.libre_gb} GB libres.`);
    else if (d.usado_pct >= UMBRAL.discoAviso) add("aviso", `disco:${d.etiqueta}`, `Disco ${d.etiqueta} al ${d.usado_pct} %`, `Quedan ${d.libre_gb} GB libres.`);
  }

  const ram = sinError(e.recursos)?.ram?.usada_pct;
  if (ram >= UMBRAL.ram) add("aviso", "ram", `Memoria al ${ram} %`, "El equipo tiene poca memoria libre.");

  for (const [ip, n] of e.fallidos_por_ip instanceof Map ? e.fallidos_por_ip : []) {
    if (n >= UMBRAL.fallidos) add("aviso", `fallidos:${ip}`, `${n} intentos fallidos`, `Desde ${ip} en los últimos 15 minutos.`);
  }

  if (e.errores_5xx_hora > 0) add("aviso", "5xx", "Errores del servidor", `${e.errores_5xx_hora} respuesta(s) con error 5xx en la última hora.`);

  const loop = e.ultima?.loop_ms;
  if (loop > UMBRAL.loopMs) add("aviso", "loop", "Servidor lento", `El proceso tarda ${loop} ms en atender (retraso del event loop).`);

  return a.sort((x, y) => (x.nivel === y.nivel ? 0 : x.nivel === "critico" ? -1 : 1));
}

/** Estado de la barra: la peor alerta manda. */
export function estadoGeneral(alertas = []) {
  if (alertas.some(x => x.nivel === "critico")) return { nivel: "Crítico", avisos: alertas.length };
  if (alertas.length) return { nivel: "Con avisos", avisos: alertas.length };
  return { nivel: "Operativo", avisos: 0 };
}

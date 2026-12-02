/**
 * salidas-historial.js
 *
 * Utilidades para mostrar las SALIDAS MANUALES de insumos (folio SAL-…)
 * junto a las solicitudes (SOL-…) dentro del "Historial de Insumos":
 *   - Admin     → Pages/Admin/HistorialInsumos.jsx
 *   - Sucursal  → Pages/Usuario/SolicitudInsumo.jsx (tab Mis Solicitudes)
 *
 * Los datos de cada salida (folio, prioridad, ruta, solicitante, responsable,
 * justificación) viven en la tabla `salida_interna` y la API los entrega como
 * campos propios de cada movimiento (folio_salida, prioridad_salida,
 * nombre_solicitante, puesto_solicitante, sucursal_solicitante, …).
 * parsearMotivoSalida() se conserva solo como respaldo para movimientos
 * antiguos cuyo motivo todavía tenga el formato "[SAL-…] Uso interno · …".
 *
 * @module client/services/salidas-historial
 * @requires ./api-client.js
 * @exports parsearMotivoSalida
 * @exports agruparSalidas
 * @exports coincideFiltrosSalida
 * @exports abrirHojaSalida
 * @exports traerSalidasManualesAdmin
 * @exports traerSalidasMiSucursal
 * @exports traerSolicitudesAdmin
 * @exports traerSolicitudesEmpleado
 */
import { apiFetch } from './api-client.js';


// Lectura del motivo del movimiento
export function parsearMotivoSalida(motivo) {
  const txt = String(motivo ?? "").trim();
  const folio = (txt.match(/\[(SAL-[^\]]+)\]/) || [])[1] || null;
  const sinFolio = txt.replace(/^\[[^\]]+\]\s*Uso interno\s*·?\s*/, "");
  const partes = sinFolio.split("·").map(s => s.trim()).filter(Boolean);
  const tomar = (pref) => {
    const i = partes.findIndex(p => p.toLowerCase().startsWith(pref.toLowerCase()));
    if (i < 0) return "";
    const v = partes[i].slice(pref.length).trim();
    partes.splice(i, 1);
    return v;
  };
  const ruta          = tomar("Ruta:");
  tomar("Destino:");            // formato antiguo (compatibilidad)
  tomar("Hora:");
  const prioridad     = tomar("Prioridad:");
  const recibe        = tomar("Recibe:");
  const entrega       = tomar("Entrega:");
  const puesto        = tomar("Puesto:");
  const sucSol        = tomar("SucSol:");
  const numEmp        = tomar("NumEmp:");
  const justificacion = tomar("Justificación:");
  // Lo que sobre sin etiqueta se trata como motivo libre.
  const texto = justificacion || partes.join(" · ");
  return { folio, ruta, prioridad, destino: ruta, recibe, entrega, puesto, sucSol, numEmp, texto };
}

/**
 * Agrupa los movimientos (uno por renglón/insumo) en UN registro por folio,
 * con forma de solicitud para poder mezclarlos en la misma tabla:
 * folio_solicitud, nombre_empleado, nombre_departamento, nombre_sucursal,
 * prioridad, estatus, total_insumos, total_piezas, insumos_nombres, fecha.
 * Devuelve la lista ordenada por fecha descendente.
 */
export function agruparSalidas(rows = []) {
  const mapa = new Map();
  rows.forEach(m => {
    // Los datos de la salida llegan en columnas propias (tabla salida_interna).
    // parsearMotivoSalida solo queda como respaldo para movimientos antiguos
    // que no se hayan migrado.
    const viejo = parsearMotivoSalida(m.motivo);
    const ruta = [m.nombre_sucursal_origen, m.nombre_sucursal_destino || m.destino_texto].filter(Boolean).join(" → ");
    const p = m.folio_salida ? {
      folio:     m.folio_salida,
      ruta,
      destino:   ruta,
      prioridad: m.prioridad_salida || "",
      recibe:    m.nombre_responsable || "",
      entrega:   m.nombre_solicitante || "",
      puesto:    m.puesto_solicitante || "",
      direccion: m.direccion_solicitante || "",
      area: m.area_solicitante || "",
      sucSol:    m.sucursal_solicitante || "",
      numEmp:    m.num_empleado_solicitante || "",
      texto:     m.justificacion || "",
    } : viejo;
    const anio = String(m.fecha ?? "").slice(0, 4) || String(new Date().getFullYear());
    const folio = p.folio || `SAL-${anio}-${m.id_movimiento}`;
    if (!mapa.has(folio)) {
      const registró = m.nombre_empleado || "";
      mapa.set(folio, {
        es_salida:       true,
        folio,
        folio_solicitud: folio,
        id_salida:       folio,
        // id numérico de salida_interna (para anular) y su estado.
        id_salida_num:   m.id_salida ?? null,
        anulada:         m.estatus_salida === "Anulada",
        motivo_anulacion: m.motivo_anulacion || "",
        fecha:           m.fecha,
        destino:         p.destino || m.nombre_sucursal_destino || "",
        recibe:          p.recibe,
        entrega:         p.entrega,
        puesto:          p.puesto,
        direccion:       p.direccion || "",
        area:            p.area || "",
        // Material que tomó el propio personal de Soporte para trabajar.
        es_soporte:      String(p.puesto || "").trim() === "Soporte Técnico",
        sucSol:         p.sucSol,
        numEmp:          p.numEmp,
        motivoTexto:     p.texto,
        nombre_sucursal: m.nombre_sucursal_destino || p.destino || "",
        // En la columna "Empleado / Área": quién se lleva el material.
        // nombre_departamento se deja VACÍO a propósito: las salidas
        // manuales no tienen área real y NO deben contarse en "Top Áreas".
        nombre_empleado:     p.entrega || p.recibe || registró,
        nombre_departamento: "",
        registrado_por:      registró,
        // "—" para que la columna de prioridad muestre un guion neutro en vez
        // de un punto gris sin texto (una salida manual no tiene prioridad).
        prioridad:           p.prioridad || "—",
        estatus:             m.estatus_salida === "Anulada" ? "Anulada" : "Entregado",
        total_insumos:       0,
        total_piezas:        0,
        insumos_nombres:     "",
        rows:                [],
      });
    }
    const g = mapa.get(folio);
    g.rows.push(m);
    g.total_piezas += Number(m.cantidad) || 0;
    if (new Date(m.fecha) > new Date(g.fecha)) g.fecha = m.fecha;
  });
  const lista = [...mapa.values()];
  lista.forEach(g => {
    g.total_insumos   = g.rows.length;
    g.insumos_nombres = g.rows.map(r => r.nombre_insumo).filter(Boolean).join(", ");
  });
  return lista.sort((a, b) => new Date(b.fecha) - new Date(a.fecha));
}

/**
 * ¿Pasa la salida los filtros activos del Historial?
 * Aplica búsqueda, estatus, prioridad, área (puesto/área del solicitante),
 * usuario y sucursal (destino o sucursal del solicitante). Todo filtro
 * activo que la salida no pueda satisfacer la excluye.
 */
export function coincideFiltrosSalida(g, f = {}) {
  const norm = v => String(v ?? "").replace(/\s+/g, " ").trim().toLowerCase();
  const q = String(f.busqueda ?? "").trim().toLowerCase();
  if (q) {
    const heno = [g.folio, g.entrega, g.recibe, g.destino, g.motivoTexto,
      g.nombre_empleado, g.registrado_por, g.insumos_nombres,
      g.puesto, g.sucSol]
      .filter(Boolean).join(" ").toLowerCase();
    if (!heno.includes(q)) return false;
  }
  if (f.estatus   && f.estatus   !== "Todos" && f.estatus   !== g.estatus) return false;
  if (f.prioridad && f.prioridad !== "Todos" && norm(g.prioridad) !== norm(f.prioridad)) return false;
  // Área: la salida guarda el área/puesto del solicitante en "Puesto:".
  if (f.area      && f.area      !== "Todos" && norm(g.puesto) !== norm(f.area)) return false;
  if (f.usuario   && f.usuario   !== "Todos") {
    // El campo es escribible: match parcial (contiene), no exacto. Revisa
    // solicitante, quien registró, quien entrega y quien recibe.
    const u = norm(f.usuario);
    if (u && ![g.nombre_empleado, g.registrado_por, g.entrega, g.recibe]
        .map(norm).some(v => v.includes(u))) return false;
  }
  // Sucursal: coincide por el destino o por la sucursal del solicitante.
  if (f.sucursal  && f.sucursal  !== "Todos"
      && norm(g.nombre_sucursal) !== norm(f.sucursal)
      && norm(g.sucSol)          !== norm(f.sucursal)) return false;
  return true;
}


/* ── Hoja de impresión (mismo payload que al registrar la salida) ─ */
export function abrirHojaSalida(g) {
  try {
    // Payload con la MISMA forma que espera ModalSalidaView (y la hoja
    // /print/salida): mapea los nombres del historial (entrega/recibe/
    // motivoTexto) a solicitante/responsable/motivo.
    const payload = {
      folio:     g.folio,
      fecha:     g.fecha,
      rows:      (g.rows ?? []).map(r => ({
        id_movimiento: r.id_movimiento,
        nombre_insumo:  r.nombre_insumo,
        descripcion:    r.descripcion,
        marca:          r.marca,
        modelo:         r.modelo,
        imagen_url:     r.imagen_url,
        cantidad:       r.cantidad,
        stock_anterior: r.stock_anterior,
        stock_nuevo:    r.stock_nuevo,
        series:         r.series || null,
      })),
      destino:        g.destino     || "",
      responsable:    g.recibe      || "",
      motivo:         g.motivoTexto || "",
      solicitante:    g.entrega     || "",
      solicitante_puesto:   g.puesto || "",
      solicitante_sucursal: g.sucSol || "",
      solicitante_direccion: g.direccion || "",
      solicitante_num:      g.numEmp || "",
      registrado_por: g.registrado_por || "",
    };
    // Guarda el payload para reimprimir desde /print/salida.
    sessionStorage.setItem("print_salida_datos", JSON.stringify(payload));
    // Abre la HOJA de impresión en una VENTANA PEQUEÑA (mismo tamaño que los
    // reportes) en vez de reemplazar la pestaña actual. El payload ya quedó
    // en sessionStorage, que el navegador copia a la ventana nueva.
    // Igual que Inventario.jsx (abrirImpresion): si el navegador bloquea la
    // ventana emergente se avisa en pantalla en vez de secuestrar la pestaña.
    const win = window.open("/print/salida", "_blank", "width=1200,height=800");
    if (!win) {
      const aviso = document.createElement("div");
      aviso.style.cssText = "position:fixed;top:16px;left:50%;transform:translateX(-50%);z-index:9999;background:#1D1D1B;color:#fff;padding:12px 20px;border-radius:10px;font-size:13px;font-weight:700;border-left:4px solid #0d9488;box-shadow:0 4px 20px rgba(0,0,0,0.4);";
      aviso.textContent = "El navegador bloqueó la ventana emergente. Permite las ventanas emergentes e intenta de nuevo.";
      document.body.appendChild(aviso);
      setTimeout(() => aviso.remove(), 5000);
    }
    return true;
  } catch {
    return false;
  }
}

// Descargas paginadas
async function traerEnBloques(urlBase, { bloque = 200, maxPaginas = 60 } = {}) {
  let out = [];
  for (let page = 1; page <= maxPaginas; page++) {
    const sep = urlBase.includes("?") ? "&" : "?";
    const r = await apiFetch(`${urlBase}${sep}page=${page}&limit=${bloque}`);
    const d = await r.json().catch(() => null);
    if (!d) break;
    const chunk = Array.isArray(d) ? d
      : Array.isArray(d.data) ? d.data
      : Array.isArray(d.rows) ? d.rows : [];
    out = out.concat(chunk);
    const total = Number(d.total);
    if (chunk.length < bloque || (Number.isFinite(total) && out.length >= total)) break;
  }
  return out;
}

/** Historial ADMIN: todas las salidas MANUALES (sin solicitud; esas ya
 *  aparecen como SOL- en el historial, aquí no se duplican). */
export async function traerSalidasManualesAdmin() {
  const rows = await traerEnBloques("/api/solicitudes/movimientos?tipo=Salida", { bloque: 500 });
  return rows.filter(m => !m.id_solicitud);
}

/** Historial SUCURSAL: salidas MANUALES destinadas a mi sucursal (las que
 *  vienen de una solicitud ya aparecen como folio SOL- en "Mis Solicitudes",
 *  aquí no se duplican). */
export async function traerSalidasMiSucursal() {
  const rows = await traerEnBloques("/api/solicitudes/movimientos/mis-salidas", { bloque: 500 });
  return rows.filter(m => !m.id_solicitud);
}

/** Solicitudes del Admin con sus filtros (ese endpoint acepta hasta 2000). */
export async function traerSolicitudesAdmin(qs) {
  const r = await apiFetch(`/api/solicitudes?${qs}`);
  const d = await r.json().catch(() => ({}));
  return Array.isArray(d?.data) ? d.data : [];
}

/** Solicitudes de un empleado (bloques de 200: ese endpoint recorta a 200 y
 *  además NO aplica estatus/prioridad/búsqueda, así que esos filtros se
 *  aplican en cliente sobre la lista combinada). */
export function traerSolicitudesEmpleado(idEmpleado) {
  return traerEnBloques(`/api/solicitudes/empleado/${idEmpleado}?page=1&limit=200`, { bloque: 200 });
}

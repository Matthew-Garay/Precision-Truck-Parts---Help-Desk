/**
 * asistente-sugerencias.js — Atajos de la conversación vacía del asistente, por rol.
 *
 * Usuario: crear un ticket, pedir un insumo, estado de sus tickets. Soporte técnico y administración:
 * prioridades del día, tickets por vencer, pendientes, stock crítico y nota de cierre. Administración
 * suma la descripción de insumos con foto. El filtro solo oculta atajos; el servidor vuelve a
 * verificar cada permiso.
 *
 * @module client/utils/asistente-sugerencias
 * @exports SUGERENCIAS, sugerenciasPara
 */

export const SUGERENCIAS = [
  { etiqueta: "Crear un ticket", texto: "crea un ticket: ", soloEmpleado: true },
  { etiqueta: "Pedir un insumo", texto: "necesito 1 ", soloEmpleado: true },
  { etiqueta: "¿Qué insumos hay?", texto: "¿qué tóner hay?" },
  { etiqueta: "Estado de mis tickets", texto: "¿en qué va mi ticket?", soloEmpleado: true },
  { etiqueta: "Resumen del día", texto: "dame el resumen operativo de hoy", soloSoporte: true },
  { etiqueta: "Tickets por vencer", texto: "¿qué tickets están por vencer el SLA?", soloSoporte: true },
  { etiqueta: "Solicitudes pendientes", texto: "¿qué solicitudes están pendientes de aprobación?", soloSoporte: true },
  { etiqueta: "Stock crítico", texto: "¿qué insumos tienen stock crítico?", soloSoporte: true },
  { etiqueta: "Nota de cierre", texto: "redacta la nota de cierre del ticket ", soloSoporte: true },
  { etiqueta: "Describir insumo con foto", texto: "describe este insumo: ", soloAdmin: true },
];

/**
 * Atajos visibles para el rol. `soporte` es verdadero para soporte técnico y para administración;
 * `esAdmin` solo para administración. Función pura.
 */
export function sugerenciasPara({ soporte = false, esAdmin = false } = {}) {
  return SUGERENCIAS.filter((s) => {
    if (s.soloSoporte) return soporte;
    if (s.soloAdmin) return esAdmin;
    if (s.soloEmpleado) return !soporte;
    return true;
  });
}

/** asistente-sugerencias.test.js — Atajos del asistente según el rol. */
import { describe, test, expect } from "vitest";
import { sugerenciasPara } from "../src/utils/asistente-sugerencias.js";

const etiquetas = (perfil) => sugerenciasPara(perfil).map((s) => s.etiqueta);

describe("atajos del asistente por rol", () => {
  test("el usuario ve sus atajos y no los de soporte", () => {
    const e = etiquetas({ soporte: false, esAdmin: false });
    expect(e).toContain("Crear un ticket");
    expect(e).toContain("Estado de mis tickets");
    expect(e).not.toContain("Resumen del día");
    expect(e).not.toContain("Nota de cierre");
    expect(e).not.toContain("Describir insumo con foto");
  });

  test("soporte técnico ve los atajos operativos y no crea tickets desde el atajo", () => {
    const e = etiquetas({ soporte: true, esAdmin: false });
    expect(e).toEqual(expect.arrayContaining(["Resumen del día", "Tickets por vencer", "Solicitudes pendientes", "Stock crítico", "Nota de cierre"]));
    expect(e).not.toContain("Crear un ticket");
    expect(e).not.toContain("Describir insumo con foto");
  });

  test("administración ve los atajos de soporte y la descripción de insumos", () => {
    const e = etiquetas({ soporte: true, esAdmin: true });
    expect(e).toContain("Resumen del día");
    expect(e).toContain("Describir insumo con foto");
    expect(e).not.toContain("Crear un ticket");
  });

  test("cada atajo tiene etiqueta y texto para rellenar el mensaje", () => {
    for (const s of sugerenciasPara({ soporte: true, esAdmin: true })) {
      expect(s.etiqueta.length).toBeGreaterThan(0);
      expect(s.texto.length).toBeGreaterThan(0);
    }
  });
});

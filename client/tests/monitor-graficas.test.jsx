/** monitor-graficas.test.jsx — Gráficas SVG del monitor del servidor. */
import { describe, test, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { puntosSerie, construirCsv } from "../src/components/Monitor/monitor-utils.js";
import { Chispa, GraficaArea, Barras, Dona } from "../src/components/Monitor/Graficas.jsx";

const T = { isDark: false, text: "#000", textMuted: "#666", textFaint: "#999", border: "#ddd", surface: "#fff", surfaceAlt: "#f8f8f8", orange: "#F47920" };
afterEach(cleanup);

describe("puntosSerie", () => {
  test("puntos de una serie de 3 valores", () => {
    expect(puntosSerie([0, 5, 10], 100, 20)).toBe("0,20 50,10 100,0");
  });
  test("null se salta y un solo valor es línea plana", () => {
    expect(puntosSerie([0, null, 10], 100, 20)).toBe("0,20 100,0");
    expect(puntosSerie([7], 100, 20)).toBe("0,0 100,0");
  });
  test("todo en cero queda pegado abajo, sin dividir entre cero", () => {
    expect(puntosSerie([0, 0], 100, 20)).toBe("0,20 100,20");
  });
  test("max fijo (porcentaje)", () => {
    expect(puntosSerie([50, 100], 100, 20, 100)).toBe("0,10 100,0");
  });
});

describe("gráficas", () => {
  test("con menos de 2 valores dice 'Reuniendo datos…'", () => {
    render(<Chispa T={T} valores={[3]} color="#F47920" etiqueta="CPU" />);
    expect(screen.getByText("Reuniendo datos…")).toBeTruthy();
  });
  test("la chispa tiene nombre accesible con el último valor", () => {
    render(<Chispa T={T} valores={[1, 2, 3]} color="#F47920" etiqueta="CPU" unidad="%" />);
    expect(screen.getByRole("img", { name: "CPU: último valor 3 %" })).toBeTruthy();
  });
  test("la gráfica de área no falla sin datos", () => {
    render(<GraficaArea T={T} series={[{ valores: [], color: "#000", tipo: "area" }]} etiqueta="Actividad" />);
    expect(screen.getByText("Reuniendo datos…")).toBeTruthy();
  });
  test("barras y dona se dibujan con nombre accesible", () => {
    render(<Barras T={T} valores={[1, 4, 2]} color="#F47920" etiqueta="Accesos por hora" />);
    render(<Dona T={T} partes={[{ valor: 3, color: "#F47920", etiqueta: "Manuales" }, { valor: 1, color: "#2563eb", etiqueta: "Insumos" }]} etiqueta="Archivos" />);
    expect(screen.getByRole("img", { name: /Accesos por hora/ })).toBeTruthy();
    expect(screen.getByRole("img", { name: /Archivos/ })).toBeTruthy();
  });
});

describe("CSV de diagnóstico", () => {
  test("incluye conectados con su IP e intentos fallidos", () => {
    const csv = construirCsv({
      servicios: [], eventos: [],
      conectados: [{ nombre: "Persona Prueba", rol: "Usuario", ips: ["203.0.113.57"], pestanas: 1, desde: "2026-12-04T09:15:00Z", agente: { navegador: "Chrome 131", sistema: "Windows" } }],
      fallidos: { recientes: [{ ip: "203.0.113.91", correo: "u•••@ejemplo.mx", intentos: 3, hora: "2026-12-04T13:58:00Z" }] },
    });
    expect(csv).toContain("CONECTADOS");
    expect(csv).toContain('"203.0.113.57"');
    expect(csv).toContain("ACCESOS FALLIDOS");
    expect(csv).toContain('"203.0.113.91"');
  });
});

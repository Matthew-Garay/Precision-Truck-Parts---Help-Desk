import { describe, test, expect } from "vitest";
import { portadaUrl } from "../src/hooks/use-pdf-cover.js";

// Las portadas viven en el servidor (storage/Manuales/portadas). La sesión va en
// la cookie httpOnly, así que la URL no lleva token.
describe("URL de la portada de un manual", () => {
  test("no lleva token en la URL", () => {
    expect(portadaUrl("/storage/Manuales/portadas/1.jpg")).toBe("/storage/Manuales/portadas/1.jpg");
    expect(portadaUrl("/storage/Manuales/portadas/1.jpg")).not.toContain("?t=");
  });
  test("sin portada devuelve null (la tarjeta muestra el ícono)", () => {
    expect(portadaUrl(null)).toBeNull();
    expect(portadaUrl(undefined)).toBeNull();
  });
});

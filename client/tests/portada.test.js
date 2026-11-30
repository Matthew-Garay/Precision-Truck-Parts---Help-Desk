import { describe, test, expect } from "vitest";
import { claveDePortada } from "../src/hooks/use-pdf-cover.js";

describe("clave de la portada de un manual", () => {
  test("no depende del token de sesión", () => {
    const sinToken = claveDePortada("/storage/Manuales/guia.pdf");
    const conToken = claveDePortada("/storage/Manuales/guia.pdf?t=eyJhbGciOi.abc.def");
    expect(conToken).toBe(sinToken);
  });
  test("cambia cuando cambia el archivo", () => {
    expect(claveDePortada("/storage/Manuales/a.pdf")).not.toBe(claveDePortada("/storage/Manuales/b.pdf"));
  });
});

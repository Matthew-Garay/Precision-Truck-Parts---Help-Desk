/**
 * asistente-pasos.test.jsx — Chat del asistente: reintento tras un error sin repetir la pregunta,
 * corte por tiempo límite y la tarjeta para reabrir un ticket. La red se simula con apiFetch.
 */
import { describe, test, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, fireEvent, cleanup, act, within } from "@testing-library/react";
import AsistentePasos from "../src/components/Conocimiento/AsistentePasos.jsx";
import { apiFetch } from "../src/services/api-client.js";

vi.mock("../src/services/api-client.js", () => ({ apiFetch: vi.fn() }));
vi.mock("../src/utils/session.js", () => ({ getUsuario: () => ({ id_rol: 2, nombre: "Prueba" }) }));

// jsdom no implementa scrollIntoView; el chat lo usa al llegar cada respuesta.
Element.prototype.scrollIntoView ??= () => {};

const T = {
  isDark: false, text: "#000", textMuted: "#666", textFaint: "#999", border: "#ddd",
  surface: "#fff", surfaceAlt: "#f8fafc", surfaceHover: "#f1f5f9", bg: "#fff", orange: "#F47920",
};
const PREGUNTA = "La impresora no imprime";

const respuesta = (cuerpo, ok = true, status = 200) => ({ ok, status, json: async () => cuerpo });

function enviarPregunta(texto) {
  fireEvent.change(screen.getByLabelText("Describe tu problema"), { target: { value: texto } });
  fireEvent.click(screen.getByRole("button", { name: "Dame los pasos" }));
}

beforeEach(() => {
  apiFetch.mockReset();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("asistente de pasos", () => {
  test("un error deja el aviso y 'Reintentar' vuelve a consultar sin repetir la pregunta", async () => {
    let intentos = 0;
    apiFetch.mockImplementation(async (url) => {
      if (url === "/api/asistente/perfil") return respuesta({ soporte: false });
      intentos += 1;
      return intentos === 1
        ? respuesta({ error: "Falla de prueba" }, false, 500)
        : respuesta({ pasos: "Revisa el cable de red." });
    });

    render(<AsistentePasos T={T} />);
    enviarPregunta(PREGUNTA);

    expect(await screen.findByText("Falla de prueba")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));

    expect(await screen.findByText("Revisa el cable de red.")).toBeTruthy();
    expect(screen.getAllByText(PREGUNTA)).toHaveLength(1);
    expect(intentos).toBe(2);
  });

  test("una respuesta que tarda más de un minuto se corta con un mensaje claro", async () => {
    vi.useFakeTimers();
    apiFetch.mockImplementation((url, opts) => {
      if (url === "/api/asistente/perfil") return Promise.resolve(respuesta({ soporte: false }));
      return new Promise((_, rechazar) => {
        opts.signal.addEventListener("abort", () => {
          rechazar(Object.assign(new Error("abortado"), { name: "AbortError" }));
        });
      });
    });

    render(<AsistentePasos T={T} />);
    enviarPregunta(PREGUNTA);
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });

    expect(screen.getByRole("alert").textContent).toContain("El asistente tardó demasiado. Intenta de nuevo.");
    expect(screen.getByRole("button", { name: "Reintentar" })).toBeTruthy();
  });

  test("la tarjeta para reabrir muestra el motivo editable y confirma con PATCH", async () => {
    apiFetch.mockImplementation(async (url) => {
      if (url === "/api/asistente/perfil") return respuesta({ soporte: false });
      if (url === "/api/asistente/pasos") {
        return respuesta({
          tipo: "reabrir",
          borrador: { id_ticket: 201, folio_ticket: "ST-20261210-0201", titulo: "Impresora de recepción", motivo: "sigue fallando" },
        });
      }
      if (url === "/api/tickets/201/reabrir") return respuesta({ ok: true });
      throw new Error(`ruta inesperada: ${url}`);
    });

    render(<AsistentePasos T={T} />);
    enviarPregunta("sigue fallando, la impresora volvió a fallar");

    const tarjeta = await screen.findByRole("group", { name: "Propuesta para reabrir ticket" });
    expect(within(tarjeta).getByRole("textbox").value).toBe("sigue fallando");

    fireEvent.click(within(tarjeta).getByRole("button", { name: "Reabrir ticket" }));
    expect(await screen.findByText(/reabierto/)).toBeTruthy();

    const llamada = apiFetch.mock.calls.find(([url]) => url === "/api/tickets/201/reabrir");
    expect(llamada[1]).toMatchObject({ method: "PATCH", body: { motivo: "sigue fallando" } });
  });
});

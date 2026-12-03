/**
 * useTemaClaro.js — Fuerza el tema claro mientras la pantalla de login está
 * montada y restaura la preferencia real del usuario al salir.
 *
 * Sin la restauración, el panel quedaba con data-theme="light" pero con los
 * tokens oscuros de React, mezclando colores. La preferencia se lee de
 * localStorage ("theme"); el tema se aplica en <html data-theme>.
 *
 * @module client/components/Login/useTemaClaro
 * @exports useTemaClaro (default)
 */
import { useLayoutEffect } from "react";

function temaGuardado() {
  try {
    return localStorage.getItem("theme") === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
}

export default function useTemaClaro() {
  useLayoutEffect(() => {
    document.documentElement.setAttribute("data-theme", "light");
    return () => document.documentElement.setAttribute("data-theme", temaGuardado());
  }, []);
}

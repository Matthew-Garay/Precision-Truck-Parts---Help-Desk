/**
 * useBloqueoLogin.js — Contadores de la pantalla de inicio de sesión.
 *
 *  - useBloqueoLogin: bloqueo temporal tras varios intentos fallidos. El fin
 *    del bloqueo se guarda en sessionStorage para sobrevivir a una recarga; al
 *    recargar, el contador SIGUE descontando (antes se quedaba congelado).
 *  - useCooldown: espera progresiva entre intentos (2s, 4s, 8s… hasta 16s).
 *
 * El navegador solo frena la insistencia visual: la protección real es el
 * límite de intentos del servidor (loginLimiter en routes/auth-routes.js).
 *
 * @module client/components/Login/useBloqueoLogin
 * @exports useBloqueoLogin, useCooldown
 */
import { useState, useCallback, useEffect, useRef } from "react";
import { BLOQUEO_SEG } from "./mensajes.js";

const CLAVE_BLOQUEO = "login_bloqueo_fin";

function leerFinBloqueo() {
  try {
    return parseInt(sessionStorage.getItem(CLAVE_BLOQUEO) || "0", 10) || 0;
  } catch {
    return 0; // sin sessionStorage (modo privado, almacenamiento bloqueado)
  }
}

function guardarFinBloqueo(fin) {
  try { sessionStorage.setItem(CLAVE_BLOQUEO, String(fin)); } catch { /* sin storage */ }
}

function limpiarFinBloqueo() {
  try { sessionStorage.removeItem(CLAVE_BLOQUEO); } catch { /* sin storage */ }
}

/**
 * Cuenta regresiva genérica: llama `alCambiar(s)` cada segundo hasta 0.
 * Devuelve la función para detenerla.
 */
function contar(segundos, setSegundos, alTerminar) {
  const id = setInterval(() => {
    setSegundos(s => {
      if (s <= 1) { clearInterval(id); alTerminar?.(); return 0; }
      return s - 1;
    });
  }, 1000);
  return () => clearInterval(id);
}

/** Bloqueo temporal de inicio de sesión. */
export function useBloqueoLogin() {
  const [segundos, setSegundos] = useState(() => {
    const restante = Math.ceil((leerFinBloqueo() - Date.now()) / 1000);
    return restante > 0 ? restante : 0;
  });
  const detener = useRef(null);

  // Si la página se recargó con un bloqueo activo, retomar la cuenta.
  useEffect(() => {
    if (segundos > 0) detener.current = contar(segundos, setSegundos, limpiarFinBloqueo);
    return () => detener.current?.();
    // Solo al montar: el arranque se lee una vez desde sessionStorage.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const iniciar = useCallback((seg = BLOQUEO_SEG) => {
    detener.current?.();
    guardarFinBloqueo(Date.now() + seg * 1000);
    setSegundos(seg);
    detener.current = contar(seg, setSegundos, limpiarFinBloqueo);
  }, []);

  return { segundos, iniciar };
}

/** Espera tras un intento fallido, para frenar intentos seguidos. */
export function useCooldown() {
  const [segundos, setSegundos] = useState(0);
  const detener = useRef(null);

  useEffect(() => () => detener.current?.(), []);

  const iniciar = useCallback((seg) => {
    detener.current?.();
    setSegundos(seg);
    detener.current = contar(seg, setSegundos);
  }, []);

  return { segundos, iniciar };
}

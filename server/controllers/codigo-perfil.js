/**
 * codigo-perfil.js — Código de confirmación por correo para cambiar datos de acceso.
 *
 * Cambiar la contraseña o el correo del perfil exige un código de 6 dígitos que
 * llega al correo registrado. Así quien encuentre una sesión abierta en un equipo
 * desatendido no puede apropiarse de la cuenta sin tener el correo.
 *
 *   solicitarCodigoPerfil  POST /api/auth/perfil/codigo  (autenticado)
 *   consumirCodigoPerfil(id, codigo)  usado por actualizarPerfil
 *
 * El código se guarda con bcrypt, caduca en 10 min y admite 5 intentos. Vive en
 * memoria: si el servidor se reinicia, hay que pedir otro código.
 *
 * @module server/controllers/codigo-perfil
 */
import bcrypt from "bcryptjs";
import crypto from "crypto";
import Empleado from "../services/empleado.js";
import { enviarCodigoPerfil } from "../config/mailer.js";

const TTL = 10 * 60 * 1000;
const MAX_INTENTOS = 5;
const codigos = new Map(); // id_empleado → { hash, expiraEn, intentos }

/** Genera y guarda un código nuevo. Devuelve el código (para enviarlo y en pruebas). */
export async function generarCodigoPerfil(idEmpleado) {
  const codigo = String(crypto.randomInt(100000, 999999));
  codigos.set(Number(idEmpleado), {
    hash: await bcrypt.hash(codigo, 10),
    expiraEn: Date.now() + TTL,
    intentos: 0,
  });
  return codigo;
}

/** Verifica el código y lo consume si es correcto. */
export async function consumirCodigoPerfil(idEmpleado, codigo) {
  const id = Number(idEmpleado);
  const entrada = codigos.get(id);
  if (!entrada || Date.now() > entrada.expiraEn) {
    codigos.delete(id);
    return { ok: false, error: "El código expiró o no existe. Pide uno nuevo." };
  }
  if (entrada.intentos >= MAX_INTENTOS) {
    codigos.delete(id);
    return { ok: false, error: "Demasiados intentos. Pide un código nuevo." };
  }
  if (!/^\d{6}$/.test(String(codigo ?? "")) || !(await bcrypt.compare(String(codigo), entrada.hash))) {
    entrada.intentos++;
    return { ok: false, error: "El código no es correcto." };
  }
  codigos.delete(id);
  return { ok: true };
}

export const solicitarCodigoPerfil = async (req, res) => {
  try {
    const emp = await Empleado.findById(req.usuario.id_empleado);
    if (!emp || !emp.email) return res.status(404).json({ error: "Usuario no encontrado" });
    const codigo = await generarCodigoPerfil(emp.id_empleado);
    await enviarCodigoPerfil({ to: emp.email, nombre: `${emp.nombre} ${emp.ap_paterno}`, codigo });
    res.json({ ok: true, message: "Te enviamos un código de 6 dígitos a tu correo. Vence en 10 minutos." });
  } catch (err) {
    console.error("[codigo-perfil]", err.message);
    res.status(500).json({ error: "No se pudo enviar el código. Intenta más tarde." });
  }
};

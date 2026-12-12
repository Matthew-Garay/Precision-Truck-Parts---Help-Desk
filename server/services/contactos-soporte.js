/**
 * contactos-soporte.js — Contactos de Soporte para temas de Odoo.
 *
 * Los datos viven en un archivo de configuración del servidor (no en el código). Si el archivo
 * falta o no es válido, la lista queda vacía y los mensajes dicen "el equipo de Soporte".
 * Los errores se registran sin el contenido del archivo.
 *
 * @module server/services/contactos-soporte
 * @exports leerContactos, contactosSoporte, textoContactos
 */
import fs from 'fs';

const RUTA_PREDETERMINADA = new URL('../config/contactos-soporte.json', import.meta.url);
const MAXIMO = 5;
const NOMBRE = /^\p{L}[\p{L} .'-]{1,79}$/u;
const CORREO = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,24}$/;

/** Deja solo los contactos con nombre y correo válidos. Función pura. */
export function validarContactos(datos) {
  const lista = Array.isArray(datos?.contactos) ? datos.contactos : [];
  return lista
    .filter((c) => c && typeof c.nombre === 'string' && typeof c.correo === 'string')
    .map((c) => ({ nombre: c.nombre.trim(), correo: c.correo.trim() }))
    .filter((c) => NOMBRE.test(c.nombre) && CORREO.test(c.correo))
    .slice(0, MAXIMO);
}

/** Lee y valida el archivo de contactos. Si no se puede leer, devuelve una lista vacía. */
export function leerContactos(ruta = RUTA_PREDETERMINADA) {
  try {
    return validarContactos(JSON.parse(fs.readFileSync(ruta, 'utf8')));
  } catch (err) {
    console.error('[contactos soporte] no se pudo leer la configuración:', err.code ?? 'formato no válido');
    return [];
  }
}

let cache = null;

/** Contactos vigentes. Se leen una vez por proceso. */
export function contactosSoporte() {
  cache ??= leerContactos();
  return cache;
}

/** Texto para una frase: "Nombre (correo) o Nombre (correo)". Sin contactos, remite al equipo de Soporte. */
export function textoContactos(lista = contactosSoporte()) {
  if (!lista.length) return 'el equipo de Soporte';
  const partes = lista.map((c) => `${c.nombre} (${c.correo})`);
  return partes.length === 1 ? partes[0] : `${partes.slice(0, -1).join(', ')} o ${partes.at(-1)}`;
}

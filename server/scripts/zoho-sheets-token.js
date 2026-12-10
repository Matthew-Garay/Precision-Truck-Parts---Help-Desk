#!/usr/bin/env node
/**
 * zoho-sheets-token.mjs
 *
 * Cambia el código de autorización del Self Client de Zoho por un refresh token
 * y lo guarda en server/.env. Los datos se piden en la terminal: no pasan por
 * el chat ni se imprimen.
 *
 * Uso (desde la raíz del proyecto):
 *   node server/scripts/zoho-sheets-token.js
 *
 * @module server/scripts/zoho-sheets-token
 * @exports actualizarEnv
 */
import { createInterface } from 'node:readline/promises';
import { stdin as entrada, stdout as salida } from 'node:process';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const SERVIDOR = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ARCHIVO_ENV = resolve(SERVIDOR, '.env');
// ID de la hoja "Inventario Insumos" (tomado del enlace de Zoho Sheets).
const DOC_ID = '4e76h9a85216c43b5489bacd5b9aab82d9225';

/**
 * Reemplaza o agrega las claves indicadas y conserva el resto de las líneas.
 * No borra nada que no sea una de esas claves.
 */
export function actualizarEnv(texto, valores) {
  const lineas = texto ? texto.split(/\r?\n/) : [];
  // Quita las líneas vacías del final para no dejar huecos antes de las claves nuevas.
  while (lineas.length && lineas[lineas.length - 1] === '') lineas.pop();
  const pendientes = { ...valores };
  const nuevas = lineas.map((linea) => {
    const m = /^([A-Z0-9_]+)=/.exec(linea);
    if (m && m[1] in pendientes) {
      const valor = pendientes[m[1]];
      delete pendientes[m[1]];
      return `${m[1]}=${valor}`;
    }
    return linea;
  });
  for (const [clave, valor] of Object.entries(pendientes)) nuevas.push(`${clave}=${valor}`);
  return nuevas.join('\n') + '\n';
}

async function main() {
  const rl = createInterface({ input: entrada, output: salida });
  try {
    const clientId = (await rl.question('Client ID: ')).trim();
    const secreto = (await rl.question('Client Secret: ')).trim();
    const codigo = (await rl.question('Código de Generate Code: ')).trim();
    const region = (await rl.question('Región (escribe com o com.mx) [com]: ')).trim() || 'com';
    if (!clientId || !secreto || !codigo) throw new Error('Faltan datos: Client ID, Client Secret y código.');
    if (region !== 'com' && region !== 'com.mx') throw new Error('La región debe ser com o com.mx.');

    const url = `https://accounts.zoho.${region}/oauth/v2/token`;
    const cuerpo = new URLSearchParams({
      grant_type: 'authorization_code',
      client_id: clientId,
      client_secret: secreto,
      code: codigo,
    });
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: cuerpo,
    });
    const datos = await res.json().catch(() => ({}));
    if (!datos.refresh_token) {
      // Solo se muestra el mensaje de error de Zoho, nunca los datos enviados.
      throw new Error(`Zoho no devolvió refresh_token. Error: ${datos.error || `HTTP ${res.status}`}. Si el código venció, genera uno nuevo.`);
    }

    const texto = existsSync(ARCHIVO_ENV) ? readFileSync(ARCHIVO_ENV, 'utf8') : '';
    writeFileSync(ARCHIVO_ENV, actualizarEnv(texto, {
      ZOHO_SHEETS_CLIENT_ID: clientId,
      ZOHO_SHEETS_CLIENT_SECRET: secreto,
      ZOHO_SHEETS_REFRESH_TOKEN: datos.refresh_token,
      ZOHO_SHEETS_DOC_ID: DOC_ID,
    }));
    console.log('Listo. Datos guardados en server/.env. Reinicia el backend y avísame.');
  } catch (e) {
    console.error(`Error: ${e.message}`);
    process.exitCode = 1;
  } finally {
    rl.close();
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();

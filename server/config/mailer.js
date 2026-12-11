/**
 * mailer.js
 *
 * Configura el transporter SMTP y expone la funcion de envio del correo
 * de recuperacion de contrasena.
 *
 * Funcionamiento general:
 *   - Crea un transporter de Nodemailer usando las variables de entorno SMTP_*.
 *   - Si SMTP_USER no esta definido, la funcion de envio retorna sin hacer nada.
 *     Esto permite usar el sistema en desarrollo sin configurar un servidor de correo.
 *   - El logo de la empresa se carga desde disco una sola vez y se adjunta al
 *     correo como imagen embebida (Content-ID: logohd) para que aparezca en el
 *     encabezado del mensaje sin depender de una URL externa.
 *
 * Funcion exportada:
 *
 *   enviarCodigoRecuperacion({ to, nombre, codigo })
 *     Envia un correo HTML con el codigo de verificacion de 6 digitos al empleado.
 *     El correo incluye:
 *       - Saludo personalizado con el nombre del empleado.
 *       - El codigo en texto grande y legible.
 *       - Fecha y hora de la solicitud en zona horaria de Hermosillo.
 *       - Instrucciones de 3 pasos para completar el restablecimiento.
 *       - Diseño claro con el logo sobre fondo blanco, y una versión de texto plano.
 *     Parametros:
 *       to     - direccion de correo del destinatario
 *       nombre - nombre completo del empleado (se usa el primer nombre y apellido)
 *       codigo - codigo numerico de 6 digitos generado por resetController.js
 *     Retorna: Promise<void>
 *
 * Variables de entorno requeridas para el envio:
 *   SMTP_HOST - servidor SMTP (ej. smtp.gmail.com)
 *   SMTP_PORT - puerto SMTP (587 para TLS, 465 para SSL)
 *   SMTP_USER - usuario de autenticacion SMTP
 *   SMTP_PASS - contrasena de aplicacion SMTP
 *   SMTP_FROM - nombre y direccion del remitente (ej. "HelpDesk" <correo@gmail.com>)
 *
 * @module server/config/mailer
 * @requires nodemailer
 * @requires fs
 * @requires path
 * @requires url
 * @exports smtpConfigurado
 * @exports enviarCodigoRecuperacion
 */
import nodemailer        from "nodemailer";
import { registrarCorreo, registrarEvento } from "../services/telemetria.js";
import fs                from "fs";
import path              from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Logo PTP by Refividrio preparado para correo: 360 px de ancho sobre fondo
// blanco sólido (sin transparencia, para que ningún cliente lo muestre como
// recuadro oscuro). Si el archivo falta, los correos se envían sin imagen.
function resolverLogo() {
  const ruta = path.resolve(__dirname, "../assets/correo/logo-ptp.png");
  if (fs.existsSync(ruta)) return ruta;
  console.warn("[mailer] Logo no encontrado - los correos se enviaran sin imagen");
  return null;
}

const LOGO_PATH = resolverLogo();

// Escapa caracteres especiales HTML para evitar inyeccion en el cuerpo del correo.
const esc = (s) =>
  String(s ?? "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;")
    .replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// Retorna la fecha y hora actual formateada en zona horaria de Hermosillo (UTC-7).
function getAhoraHermosillo() {
  const now = new Date();
  const opts = { timeZone: "America/Hermosillo" };

  const weekday = new Intl.DateTimeFormat("es-MX", { ...opts, weekday: "long" }).format(now);
  // Fecha como día/mes/año (formato único del sistema): "17/11/2026".
  const fecha   = new Intl.DateTimeFormat("es-MX", { ...opts, day: "2-digit", month: "2-digit", year: "numeric" }).format(now);

  const h24  = parseInt(new Intl.DateTimeFormat("es-MX", { ...opts, hour: "numeric", hour12: false }).format(now), 10);
  const min  = new Intl.DateTimeFormat("es-MX", { ...opts, minute: "2-digit" }).format(now).padStart(2, "0");
  const h12  = h24 % 12 === 0 ? 12 : h24 % 12;
  const ampm = h24 < 12 ? "a.m." : "p.m.";

  const diaCap = weekday.charAt(0).toUpperCase() + weekday.slice(1);
  return `${diaCap} ${fecha} a las ${h12}:${min} ${ampm}`;
}

// ── Configuración del transporte ──────────────────────────────────────
// Nodemailer es genérico: el MISMO código sirve para Gmail, Zoho, Outlook o
// cualquier servidor SMTP; lo único que cambia son las variables del .env.
// Referencia rápida (copia siempre los datos exactos que Zoho muestra en
// Configuración → Cuentas de correo, porque dependen del centro de datos):
//   Zoho Mail → smtp.zoho.com · 465 (SSL) o 587 (TLS)
//               smtppro.zoho.com si la cuenta de pago usa dominio propio
//   Gmail     → smtp.gmail.com · 587 (exige contraseña de aplicación)
//   Outlook   → smtp.office365.com · 587
// En Zoho el usuario es el CORREO COMPLETO y el remitente (SMTP_FROM) debe
// coincidir con esa misma cuenta; si no, Zoho responde "Transmisión no
// permitida" y el correo no sale.
const PUERTOS_SSL = new Set([465, 8465, 994]);

const SMTP_PORT = parseInt(process.env.SMTP_PORT, 10) || 587;
const SMTP_SECURE = process.env.SMTP_SECURE !== undefined
  ? process.env.SMTP_SECURE === "true"
  : PUERTOS_SSL.has(SMTP_PORT);

// Avisos de configuración: fallan en caliente y es más fácil que adivinar
const PASS_PENDIENTE = /^PEGAR_|^TU_CONTRASENA|^X{4,}$/i;

/**
 * smtpConfigurado()
 *   true solo si hay usuario, contraseña REAL (no el valor de ejemplo) y
 *   host. Evita que el arranque anuncie "correos activos" cuando en realidad
 *   el .env todavía trae el placeholder de la contraseña.
 */
export function smtpConfigurado() {
  return Boolean(
    process.env.SMTP_USER &&
    process.env.SMTP_HOST &&
    process.env.SMTP_PASS &&
    !PASS_PENDIENTE.test(process.env.SMTP_PASS.trim())
  );
}

// Avisos detallados de configuración de correo. Por defecto NO se imprimen para
// mantener limpia la consola al arrancar: el banner del servidor ya resume el
// estado de SMTP ("No configurado - correos desactivados"). Actívalos con
// MAILER_DEBUG=1 en el .env cuando estés configurando el envío y necesites la
// pista exacta de qué variable falta o sigue con el valor de ejemplo.
if (process.env.MAILER_DEBUG === "1") {
  if (process.env.SMTP_USER && !process.env.SMTP_HOST)
    console.warn("[mailer] SMTP_USER definido pero falta SMTP_HOST — revisa el .env");
  if (process.env.SMTP_USER && PASS_PENDIENTE.test((process.env.SMTP_PASS ?? "").trim()))
    console.warn("[mailer] SMTP_PASS sigue con el valor de ejemplo: pega la contraseña específica de la aplicación de Zoho en el .env");
  else if (process.env.SMTP_USER && !process.env.SMTP_PASS)
    console.warn("[mailer] SMTP_USER definido pero falta SMTP_PASS — en Zoho y Gmail usa una contraseña específica para la aplicación");
  if (process.env.SMTP_USER && !process.env.SMTP_FROM)
    console.warn("[mailer] Falta SMTP_FROM — se usará el SMTP_USER como remitente");
}

// Transporter de Nodemailer. Se crea una sola vez al cargar el modulo.
const transporter = nodemailer.createTransport({
  host:   process.env.SMTP_HOST,
  port:   SMTP_PORT,
  secure: SMTP_SECURE,
  auth:   { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
  // Sin límites, un servidor SMTP lento deja la petición de recuperación colgada
  // hasta dos minutos (valor por defecto de Nodemailer).
  connectionTimeout: 10000,
  greetingTimeout:   10000,
  socketTimeout:     20000,
});

/**
 * Envia el correo de recuperacion de contrasena con el codigo de verificacion.
 *
 * @param {object} params
 * @param {string} params.to     - Direccion de correo del destinatario
 * @param {string} params.nombre - Nombre completo del empleado
 * @param {string|number} params.codigo - Codigo de verificacion de 6 digitos
 * @returns {Promise<void>}
 */
/** Comprueba que el servidor SMTP responde y acepta la cuenta (sin enviar correo). */
export async function verificarSmtp() {
  return transporter.verify();
}

/** vigencia: texto del tiempo de validez (10 minutos al recuperar, 48 horas en el alta). */
export async function enviarCodigoRecuperacion({ to, nombre, codigo, vigencia = "10 minutos" }) {
  // Las pruebas (NODE_ENV=test) nunca mandan correo real: el código se guarda igual y se verifica en memoria.
  if (!process.env.SMTP_USER || process.env.NODE_ENV === "test") return;

  const partes   = nombre.trim().split(/\s+/);
  const nombre1  = esc(partes[0] ?? "");
  const apellido = esc(partes[1] ?? "");
  const codigoStr = String(codigo);
  const ahora    = getAhoraHermosillo();

  // Logo de 150 px de ancho (360x278 de origen, proporción conservada). El
  // fondo blanco va en el atributo style porque algunos clientes ignoran las
  // hojas de estilo.
  const logoTag =
    `<img src="cid:logohd" alt="PTP by Refividrio" width="150" height="116" ` +
    `style="display:block;margin:0 auto;border:0;width:150px;height:116px;background:#ffffff;" />`;

  const html =
    `<!DOCTYPE html>` +
    `<html lang="es" xmlns="http://www.w3.org/1999/xhtml">` +
    `<head>` +
      `<meta charset="UTF-8"/>` +
      `<meta name="viewport" content="width=device-width,initial-scale=1"/>` +
      `<meta http-equiv="X-UA-Compatible" content="IE=edge"/>` +
      // Evita que el cliente de correo invierta los colores al detectado en
      // modo oscuro (Gmail/Outlook en móvil) y vuelva negro el fondo del logo.
      // Diseño solo claro: el logo tiene fondo blanco propio y el correo no
      // se invierte en modo oscuro, así no aparece ningún recuadro negro.
      `<meta name="color-scheme" content="light"/>` +
      `<meta name="supported-color-schemes" content="light"/>` +
      `<title>Código de verificación - Precision HelpDesk</title>` +
      `<style>` +
        `body,table,td,p,a,div{margin:0;padding:0;font-family:Arial,Helvetica,sans-serif!important;}` +
        `body{background-color:#ffffff;}` +
      `</style>` +
    `</head>` +
    `<body style="margin:0;padding:0;background:#ffffff;">` +

    `<table class="r-outer" role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#ffffff;padding:0;">` +
      `<tr><td align="center">` +

        `<table class="r-card" role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#ffffff;border-radius:8px;overflow:hidden;box-shadow:0 4px 6px rgba(0,0,0,0.05);">` +

          `<tr>` +
            `<td class="r-hdr" align="center" style="background:#ffffff;padding:28px 36px;border-bottom:4px solid #E56B00;">` +
              `<table class="r-logo" role="presentation" cellpadding="0" cellspacing="0" width="100%" style="background:#ffffff;border-collapse:collapse;">` +
                `<tr><td align="center" style="background:#ffffff;padding:0;">` +
                  logoTag +
                `</td></tr>` +
              `</table>` +
            `</td>` +
          `</tr>` +

          `<tr>` +
            `<td class="r-body" style="background:#ffffff;padding:36px 36px 32px 36px;">` +

              `<p class="r-t-main" style="margin:0 0 20px 0;font-size:16px;font-weight:600;color:#111111;text-align:center;">` +
                `Hola, ${nombre1}${apellido ? " " + apellido : ""}!` +
              `</p>` +

              `<p class="r-t-sub" style="margin:0 0 24px 0;font-size:13px;line-height:1.75;color:#444444;text-align:left;">` +
                `Hemos recibido una solicitud para restablecer la contraseña de tu cuenta en Precision HelpDesk. Para continuar, utiliza el siguiente código de verificación:` +
              `</p>` +

              `<p style="margin:0 0 16px 0;font-size:26px;font-weight:700;color:#111111;text-align:center;letter-spacing:0;">${codigoStr}</p>` +

              `<p class="r-t-sub" style="margin:0 0 8px 0;font-size:12px;color:#888888;text-align:center;line-height:1.6;">` +
                `Código válido por ${esc(vigencia)}` +
              `</p>` +
              `<p class="r-t-sub" style="margin:0 0 28px 0;font-size:12px;color:#888888;text-align:center;line-height:1.6;">` +
                `Solicitado el ${ahora}` +
              `</p>` +

              `<table class="r-box" role="presentation" cellpadding="0" cellspacing="0" width="100%" style="background:#f9f9fa;border:1px solid #e5e7eb;border-radius:8px;">` +
                `<tr>` +
                  `<td style="padding:20px 24px;">` +
                    `<p style="margin:0 0 12px 0;font-size:11px;font-weight:700;color:#999999;text-transform:uppercase;letter-spacing:0.6px;">Instrucciones</p>` +
                    `<p style="margin:0 0 6px 0;font-size:13px;color:#444444;line-height:1.6;">1. &nbsp;Regresa a la pantalla de inicio de sesión.</p>` +
                    `<p style="margin:0 0 6px 0;font-size:13px;color:#444444;line-height:1.6;">2. &nbsp;Introduce el código en el campo de verificación.</p>` +
                    `<p style="margin:0;font-size:13px;color:#444444;line-height:1.6;">3. &nbsp;Define tu nueva contraseña.</p>` +
                  `</td>` +
                `</tr>` +
              `</table>` +

              `<p style="margin:24px 0 0 0;font-size:12px;color:#888888;line-height:1.6;text-align:left;">` +
                `Si no solicitaste este cambio, ignora este mensaje. Tu contraseña no se modificará.` +
              `</p>` +

            `</td>` +
          `</tr>` +

          `<tr>` +
            `<td class="r-footer" style="background:#f9f9fa;border-top:1px solid #eeeeee;padding:24px 36px;text-align:center;">` +
              `<p class="r-t-foot" style="margin:0 0 4px 0;font-size:11px;color:#888888;line-height:1.7;text-align:center;">` +
                `Este correo se generó automáticamente. No respondas a esta dirección.` +
              `</p>` +
              `<p class="r-t-foot" style="margin:0;font-size:11px;color:#aaaaaa;">Precision HelpDesk 2026</p>` +
            `</td>` +
          `</tr>` +

        `</table>` +

      `</td></tr>` +
    `</table>` +

    `</body></html>`;

  // Versión de texto plano: la leen los clientes sin HTML y mejora la entregabilidad.
  const texto =
    `Hola, ${partes[0] ?? ""}${partes[1] ? " " + partes[1] : ""}!\n\n` +
    `Hemos recibido una solicitud para restablecer la contraseña de tu cuenta en Precision HelpDesk.\n\n` +
    `Código de verificación: ${codigoStr}\n` +
    `Válido por ${vigencia}.\nSolicitado el ${ahora}\n\n` +
    `Instrucciones:\n` +
    `1. Regresa a la pantalla de inicio de sesión.\n` +
    `2. Introduce el código en el campo de verificación.\n` +
    `3. Define tu nueva contraseña.\n\n` +
    `Si no solicitaste este cambio, ignora este mensaje. Tu contraseña no se modificará.\n\n` +
    `Este correo se generó automáticamente. No respondas a esta dirección.\n` +
    `Precision HelpDesk 2026\n`;

  try {
    await transporter.sendMail({
      // Sin SMTP_FROM se usa la misma cuenta de salida: es lo que exigen
      // Zoho y Gmail (el remitente debe coincidir con el usuario autenticado).
      from:    process.env.SMTP_FROM || process.env.SMTP_USER,
      to,
      subject: "=?UTF-8?Q?C=C3=B3digo_de_verificaci=C3=B3n?=",
      text:    texto,
      html,
      attachments: LOGO_PATH ? [{
        filename: "logo.png",
        path:     LOGO_PATH,
        cid:      "logohd",
      }] : [],
    });
    registrarCorreo(true);
  } catch (err) {
    registrarCorreo(false);
    registrarEvento("ERROR", "SMTP", `No se envió el código de verificación: ${err.message}`);
    throw err;
  }
}


/**
 * Correo sencillo (asunto y HTML) para avisos del sistema, p. ej. cierre de tickets.
 * Sin SMTP configurado o en pruebas no envía nada. Lanza error si el envío falla; quien llama decide.
 */
export async function enviarCorreo({ to, asunto, html, texto }) {
  if (!process.env.SMTP_USER || process.env.NODE_ENV === "test" || !to) return false;
  await transporter.sendMail({
    from:    process.env.SMTP_FROM || process.env.SMTP_USER,
    to,
    subject: asunto,
    html,
    text:    texto,
  });
  return true;
}

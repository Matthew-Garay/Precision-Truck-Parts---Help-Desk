/** foto-empleado.test.js — Foto de perfil desde Zoho: solo hosts de Zoho, URL versionada. */
import { test, describe, after } from "node:test";
import assert from "node:assert/strict";
import { esUrlZoho, urlFoto } from "../services/foto-empleado.js";
import pool from "../config/db.js";

// El módulo abre el pool de MySQL; hay que cerrarlo o el proceso no termina.
after(() => pool.end());

describe("esUrlZoho", () => {
  test("acepta hosts de Zoho por https", () => {
    assert.equal(esUrlZoho("https://contacts.zoho.com/file?ID=1"), true);
    assert.equal(esUrlZoho("https://profile.zoho.eu/x.jpg"), true);
    assert.equal(esUrlZoho("https://files.zohocdn.com/a.png"), true);
  });
  test("rechaza otros dominios, http y URLs inválidas", () => {
    assert.equal(esUrlZoho("https://evil.com/zoho.com.jpg"), false);
    assert.equal(esUrlZoho("https://zoho.com.evil.net/a.jpg"), false);
    assert.equal(esUrlZoho("http://contacts.zoho.com/a.jpg"), false);
    assert.equal(esUrlZoho("http://169.254.169.254/latest"), false);
    assert.equal(esUrlZoho("no es url"), false);
    assert.equal(esUrlZoho(undefined), false);
  });
});

describe("urlFoto", () => {
  test("sin fecha no hay foto", () => {
    assert.equal(urlFoto(5, null), null);
  });
  test("con fecha devuelve la ruta autenticada con versión", () => {
    const f = new Date("2026-12-04T10:00:00Z");
    assert.equal(urlFoto(5, f), `/api/empleados/5/foto?v=${f.getTime()}`);
  });
});

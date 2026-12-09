import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bloquearAdmin } from '../middlewares/bloquear-admin.js';

const ejecutar = (usuario) => {
  const res = {
    code: 200, body: null,
    status(c) { this.code = c; return this; },
    json(b) { this.body = b; return this; },
  };
  let siguiente = false;
  bloquearAdmin({ usuario }, res, () => { siguiente = true; });
  return { res, siguiente };
};

test('el administrador (id_rol 1) recibe 403 y no pasa al controlador', () => {
  const { res, siguiente } = ejecutar({ id_empleado: 1, id_rol: 1 });
  assert.equal(siguiente, false);
  assert.equal(res.code, 403);
  assert.match(res.body.error, /administradores no crean tickets/);
});

test('el empleado de rol Usuario (id_rol 2) pasa', () => {
  const { siguiente } = ejecutar({ id_empleado: 7, id_rol: 2 });
  assert.equal(siguiente, true);
});

test('sin usuario en la petición no bloquea aquí (requireAuth ya lo rechazó antes)', () => {
  const { siguiente } = ejecutar(undefined);
  assert.equal(siguiente, true);
});

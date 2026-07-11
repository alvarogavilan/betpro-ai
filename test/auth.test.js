import test from 'node:test';
import assert from 'node:assert/strict';
import { getRole, hasRole, isAdmin, isCEO, requireRole, ROLES } from '../auth.js';

const req = (headers = {}, path = '/') => new Request(`https://betpro.test${path}`, { headers });

test('comprueba roles desde configuración centralizada', () => {
  const env = { BETPRO_ROLE_TOKENS: JSON.stringify({ api123: 'API', ceo123: 'CEO' }) };
  assert.equal(getRole(req({ authorization: 'Bearer api123' }), env), ROLES.API);
  assert.equal(getRole(req({ 'x-betpro-token': 'ceo123' }), env), ROLES.CEO);
  assert.equal(getRole(req(), env), ROLES.GUEST);
});

test('herencia de permisos', () => {
  assert.equal(hasRole(ROLES.CEO, ROLES.ADMIN), true);
  assert.equal(hasRole(ROLES.ADMIN, ROLES.USER), true);
  assert.equal(hasRole(ROLES.USER, ROLES.ADMIN), false);
  assert.equal(hasRole(ROLES.GUEST, ROLES.USER), false);
});

test('acceso permitido', () => {
  const env = { BETPRO_OPERATOR_TOKEN: 'op-token' };
  assert.deepEqual(requireRole(req({ authorization: 'Bearer op-token' }), env, ROLES.API), { ok: true, role: ROLES.OPERATOR });
});

test('acceso denegado', () => {
  const result = requireRole(req(), {}, ROLES.USER);
  assert.equal(result.ok, false);
  assert.equal(result.role, ROLES.GUEST);
  assert.equal(result.requiredRole, ROLES.USER);
});

test('compatibilidad con BETPRO_ADMIN_TOKEN', () => {
  const env = { BETPRO_ADMIN_TOKEN: 'legacy-admin' };
  const request = req({ 'x-betpro-admin-token': 'legacy-admin' });
  assert.equal(getRole(request, env), ROLES.ADMIN);
  assert.equal(isAdmin(request, env), true);
  assert.equal(isCEO(request, env), false);
});

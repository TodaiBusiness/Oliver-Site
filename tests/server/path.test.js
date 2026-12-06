/* Normalização do caminho da API (server/http/path.js). */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeApiPath } from '../../server/http/path.js';

test('chamada direta a /api passa intacta', () => {
  assert.equal(normalizeApiPath('/api/auth/login'), '/api/auth/login');
  assert.equal(normalizeApiPath('/api/projects'), '/api/projects');
  assert.equal(normalizeApiPath('/api/admin/clients/2/projects'), '/api/admin/clients/2/projects');
});

test('não confunde caminho que apenas começa parecido', () => {
  assert.equal(normalizeApiPath('/api-docs'), '/api-docs');
});

test('entrada inválida vira raiz em vez de quebrar', () => {
  assert.equal(normalizeApiPath(''), '/');
  assert.equal(normalizeApiPath(null), '/');
  assert.equal(normalizeApiPath(undefined), '/');
  assert.equal(normalizeApiPath(42), '/');
});

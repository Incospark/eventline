import assert from 'node:assert/strict';
import { test } from 'node:test';
import { restoreSession, sessionKey, tokenExpiresAt } from '../src/services/session.js';

const storage = (value) => ({
  getItem(key) {
    assert.equal(key, sessionKey);
    return value;
  },
});

const token = (exp) => `fixture.${Buffer.from(JSON.stringify({ exp })).toString('base64url')}.fixture`;
const user = { id: 'fixture-user', role: 'user' };

test('restores a tab session until its JWT expiration', () => {
  const session = { user, token: token(3) };
  assert.equal(tokenExpiresAt(session.token), 3000);
  assert.deepEqual(restoreSession(storage(JSON.stringify(session)), 2999), session);
  assert.equal(restoreSession(storage(JSON.stringify(session)), 3000), null);
});

test('ignores invalid storage and invalid token claims', () => {
  assert.equal(restoreSession(storage('{malformed'), 0), null);
  assert.equal(restoreSession(storage(JSON.stringify({ user, token: token('3') })), 0), null);
  assert.equal(restoreSession(storage(JSON.stringify({ token: token(3) })), 0), null);
  assert.equal(restoreSession({ getItem() { throw new Error('Storage disabled'); } }, 0), null);
});

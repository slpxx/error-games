import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { start, callback, redeem, seal, unseal, smallBody } from '../src/lib/apple-desktop.ts';
process.env.APPLE_DESKTOP_RELAY_KEY = randomBytes(32).toString('hex');
const verifier = randomBytes(32).toString('base64url');
const challenge = createHash('sha256').update(verifier).digest('base64url');
const clientState = randomBytes(32).toString('base64url');
const makeState = () => new URL(start(49152, challenge, clientState)).searchParams.get('state');
test('login uses fixed Apple identity and HTTPS callback', () => {
  const u = new URL(start(49152, challenge, clientState));
  assert.equal(u.origin, 'https://appleid.apple.com');
  assert.equal(u.searchParams.get('client_id'), 'com.error.blooder.applelogin');
  assert.equal(u.searchParams.get('redirect_uri'), 'https://errorcoltd.com/api/auth/apple/desktop/callback');
});
test('callback only returns proof-bound encrypted ticket to loopback', () => {
  const u = new URL(callback(makeState(), 'private-code', ''));
  assert.equal(u.origin, 'http://127.0.0.1:49152');
  assert.equal(u.pathname, '/blooder/apple/callback');
  assert.equal(u.searchParams.get('state'), clientState);
  assert.ok(!u.toString().includes('private-code'));
  const ticket = u.searchParams.get('ticket');
  assert.equal(redeem(ticket, verifier).code, 'private-code');
  assert.throws(() => redeem(ticket, randomBytes(32).toString('base64url')));
});
test('tampered, expired and wrong-purpose states fail closed', () => {
  const state = makeState();
  assert.throws(() => callback((state[0] === 'A' ? 'B' : 'A') + state.slice(1), 'x', ''));
  assert.throws(() => callback(seal({ ...unseal(state), exp: Date.now() - 1 }), 'x', ''));
  const ticket = new URL(callback(state, 'x', '')).searchParams.get('ticket');
  assert.throws(() => callback(ticket, 'x', ''));
});
test('port, state, challenge validation prevents arbitrary redirects', () => {
  for (const port of [0, 80, 1023, 65536, NaN, 1.5]) assert.throws(() => start(port, challenge, clientState));
  assert.throws(() => start(49152, 'https://attacker.invalid', clientState));
  assert.throws(() => start(49152, challenge, 'short'));
});
test('provider cancellation relays sanitized error and no ticket', () => {
  const u = new URL(callback(makeState(), '', 'user_cancelled_authorize'));
  assert.equal(u.searchParams.get('error'), 'cancelled');
  assert.equal(u.searchParams.get('ticket'), null);
});
test('large body is rejected even without content-length', async () => {
  await assert.rejects(smallBody(new Request('https://example.com', { method: 'POST', body: 'x'.repeat(16385) })));
});

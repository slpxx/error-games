import { createCipheriv, createDecipheriv, createHash, createPrivateKey, createPublicKey, randomBytes, sign, timingSafeEqual, verify } from 'node:crypto';
import type { JsonWebKey } from 'node:crypto';

const clientId = 'com.error.blooder.applelogin';
const issuer = 'https://appleid.apple.com';
export const callbackUrl = 'https://errorcoltd.com/api/auth/apple/desktop/callback';
export const headers = { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff' };
const tokenPattern = /^[A-Za-z0-9_-]{43}$/;
type Session = { kind: 'state'; exp: number; port: number; challenge: string; clientState: string; nonce: string };
type Ticket = { kind: 'ticket'; exp: number; session: Session; code: string };

function key(): Buffer {
  const value = process.env.APPLE_DESKTOP_RELAY_KEY;
  if (!value || !/^[a-fA-F0-9]{64}$/.test(value)) throw new Error('configuration');
  return Buffer.from(value, 'hex');
}
export function seal(value: Session | Ticket): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(), iv);
  cipher.setAAD(Buffer.from('blooder-apple-desktop-v1'));
  const body = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64url');
}
export function unseal(value: string): Session | Ticket {
  if (!/^[A-Za-z0-9_-]{40,8192}$/.test(value)) throw new Error('invalid_request');
  const body = Buffer.from(value, 'base64url');
  const cipher = createDecipheriv('aes-256-gcm', key(), body.subarray(0, 12));
  cipher.setAAD(Buffer.from('blooder-apple-desktop-v1'));
  cipher.setAuthTag(body.subarray(12, 28));
  const decoded = JSON.parse(Buffer.concat([cipher.update(body.subarray(28)), cipher.final()]).toString('utf8'));
  if (!Number.isFinite(decoded.exp) || decoded.exp <= Date.now()) throw new Error('expired');
  return decoded;
}
export function start(port: number, challenge: string, clientState: string) {
  if (!Number.isInteger(port) || port < 1024 || port > 65535 || !tokenPattern.test(challenge) || !tokenPattern.test(clientState)) throw new Error('invalid_request');
  // No caller-controlled hostname, redirect path or Apple client ID.
  const session: Session = { kind: 'state', exp: Date.now() + 300_000, port, challenge, clientState, nonce: randomBytes(32).toString('base64url') };
  const params = new URLSearchParams({ client_id: clientId, redirect_uri: callbackUrl, response_type: 'code', response_mode: 'form_post', scope: 'email', state: seal(session), nonce: session.nonce });
  return `${issuer}/auth/authorize?${params}`;
}
export function callback(state: string, code: string, error: string): string {
  const session = unseal(state);
  if (session.kind !== 'state') throw new Error('invalid_request');
  const url = new URL(`http://127.0.0.1:${session.port}/blooder/apple/callback`);
  url.searchParams.set('state', session.clientState);
  if (error) {
    url.searchParams.set('error', error === 'user_cancelled_authorize' || error === 'access_denied' ? 'cancelled' : 'authorization_failed');
  } else {
    if (!code || code.length > 4096) throw new Error('invalid_request');
    // Only an encrypted, proof-bound, short-lived ticket travels through browser history.
    url.searchParams.set('ticket', seal({ kind: 'ticket', session, code, exp: Math.min(session.exp, Date.now() + 60_000) }));
  }
  return url.toString();
}
export function redeem(ticket: string, verifier: string): Ticket {
  if (!/^[A-Za-z0-9._~-]{43,128}$/.test(verifier)) throw new Error('invalid_request');
  const decoded = unseal(ticket);
  if (decoded.kind !== 'ticket' || decoded.session.exp <= Date.now()) throw new Error('invalid_request');
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  const expected = Buffer.from(decoded.session.challenge);
  if (expected.length !== challenge.length || !timingSafeEqual(expected, Buffer.from(challenge))) throw new Error('invalid_request');
  return decoded;
}
function clientSecret() {
  const team = process.env.APPLE_TEAM_ID;
  const kid = process.env.APPLE_KEY_ID;
  const pem = process.env.APPLE_PRIVATE_KEY?.replace(/\\n/g, '\n');
  if (!team || !kid || !pem) throw new Error('configuration');
  const now = Math.floor(Date.now() / 1000);
  const head = Buffer.from(JSON.stringify({ alg: 'ES256', kid })).toString('base64url');
  const body = Buffer.from(JSON.stringify({ iss: team, iat: now, exp: now + 300, aud: issuer, sub: clientId })).toString('base64url');
  const data = `${head}.${body}`;
  return `${data}.${sign('sha256', Buffer.from(data), { key: createPrivateKey(pem), dsaEncoding: 'ieee-p1363' }).toString('base64url')}`;
}
let jwks: { expires: number; keys: Array<JsonWebKey & { kid: string }> } | undefined;
async function validateIdentity(token: string, nonce: string) {
  const parts = token.split('.');
  if (parts.length !== 3) throw new Error('invalid_identity');
  const head = JSON.parse(Buffer.from(parts[0], 'base64url').toString());
  if (head.alg !== 'RS256' || typeof head.kid !== 'string') throw new Error('invalid_identity');
  if (!jwks || jwks.expires < Date.now() || !jwks.keys.some(k => k.kid === head.kid)) {
    const response = await fetch(`${issuer}/auth/keys`, { signal: AbortSignal.timeout(10_000), cache: 'no-store' });
    if (!response.ok) throw new Error('provider_unavailable');
    const data = await response.json();
    if (!Array.isArray(data.keys)) throw new Error('provider_unavailable');
    jwks = { expires: Date.now() + 3_600_000, keys: data.keys };
  }
  const jwk = jwks.keys.find(k => k.kid === head.kid);
  if (!jwk || !verify('RSA-SHA256', Buffer.from(`${parts[0]}.${parts[1]}`), createPublicKey({ key: jwk, format: 'jwk' }), Buffer.from(parts[2], 'base64url'))) throw new Error('invalid_identity');
  const claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString());
  const now = Math.floor(Date.now() / 1000);
  if (claims.iss !== issuer || claims.aud !== clientId || !Number.isFinite(claims.exp) || claims.exp <= now || !Number.isFinite(claims.iat) || claims.iat > now + 60 || claims.nonce !== nonce || typeof claims.sub !== 'string' || !claims.sub) throw new Error('invalid_identity');
}
export async function exchange(ticket: string, verifier: string): Promise<string> {
  const data = redeem(ticket, verifier);
  const response = await fetch(`${issuer}/auth/token`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret(), code: data.code, grant_type: 'authorization_code', redirect_uri: callbackUrl }), signal: AbortSignal.timeout(10_000), cache: 'no-store' });
  if (!response.ok) throw new Error('exchange_failed');
  const tokens = await response.json();
  if (typeof tokens.id_token !== 'string') throw new Error('exchange_failed');
  await validateIdentity(tokens.id_token, data.session.nonce);
  // Apple consumes authorization codes once. Never retry with a new operation or log tokens.
  return tokens.id_token;
}
export async function smallBody(request: Request): Promise<string> {
  const reader = request.body?.getReader();
  if (!reader) throw new Error('invalid_request');
  const chunks: Uint8Array[] = []; let size = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > 16384) { await reader.cancel(); throw new Error('invalid_request'); }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString('utf8');
}

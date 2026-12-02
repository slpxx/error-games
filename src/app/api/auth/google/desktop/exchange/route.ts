import { headers, smallBody } from '@/lib/apple-desktop';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function POST(request: Request) {
  try {
    if (!request.headers.get('content-type')?.startsWith('application/json')) throw new Error();
    const p = JSON.parse(await smallBody(request));
    if (!Number.isInteger(p.port) || p.port < 1024 || p.port > 65535 || typeof p.code !== 'string' || !p.code || p.code.length > 4096 || typeof p.verifier !== 'string' || !/^[A-Za-z0-9._~-]{43,128}$/.test(p.verifier)) throw new Error();
    const secret = process.env.GOOGLE_DESKTOP_CLIENT_SECRET;
    if (!secret) throw new Error();
    const response = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST', cache: 'no-store', signal: AbortSignal.timeout(10000),
      body: new URLSearchParams({ client_id: '866991696732-c8cut4m7icd78fmj1k2voskdteg36072.apps.googleusercontent.com', client_secret: secret, code: p.code, code_verifier: p.verifier, grant_type: 'authorization_code', redirect_uri: `http://127.0.0.1:${p.port}/` })
    });
    if (!response.ok) throw new Error();
    const tokens = await response.json();
    if (typeof tokens.id_token !== 'string') throw new Error();
    return Response.json({ idToken: tokens.id_token }, { headers });
  } catch {
    return Response.json({ error: 'google_login_failed' }, { status: 400, headers });
  }
}

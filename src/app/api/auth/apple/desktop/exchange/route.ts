import { exchange, headers, smallBody } from '@/lib/apple-desktop';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function POST(request: Request) {
  try {
    if (!request.headers.get('content-type')?.startsWith('application/json')) throw new Error();
    const p = JSON.parse(await smallBody(request));
    if (typeof p.ticket !== 'string' || typeof p.verifier !== 'string') throw new Error();
    const idToken = await exchange(p.ticket, p.verifier);
    return Response.json({ idToken }, { headers });
  } catch {
    return Response.json({ error: 'apple_login_failed' }, { status: 400, headers });
  }
}

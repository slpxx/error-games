import { callback, headers, smallBody } from '@/lib/apple-desktop';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function POST(request: Request) {
  try {
    if (!request.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded')) throw new Error();
    const p = new URLSearchParams(await smallBody(request));
    return new Response(null, { status: 303, headers: { ...headers, Location: callback(p.get('state') ?? '', p.get('code') ?? '', p.get('error') ?? '') } });
  } catch {
    return new Response('Apple login expired or could not be verified. Return to the game and try again.', { status: 400, headers });
  }
}

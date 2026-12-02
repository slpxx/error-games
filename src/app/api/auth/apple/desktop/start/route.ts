import { headers, start } from '@/lib/apple-desktop';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function GET(request: Request) {
  try {
    const p = new URL(request.url).searchParams;
    return new Response(null, { status: 302, headers: { ...headers, Location: start(Number(p.get('port')), p.get('challenge') ?? '', p.get('state') ?? '') } });
  } catch {
    return new Response('Unable to start Apple login. Return to the game and try again.', { status: 400, headers });
  }
}

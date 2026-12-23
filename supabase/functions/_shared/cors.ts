function resolveAllowedOrigin(req?: Request): string {
  const configured = Deno.env.get('ALLOWED_ORIGINS')?.trim();
  if (!configured) return '*';
  const allowlist = configured.split(',').map((s) => s.trim()).filter(Boolean);
  const reqOrigin = req?.headers.get('Origin') ?? '';
  if (reqOrigin && allowlist.includes(reqOrigin)) return reqOrigin;
  return allowlist[0] ?? '*';
}

export function getCorsHeaders(req?: Request) {
  return {
    'Access-Control-Allow-Origin': resolveAllowedOrigin(req),
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
}

export const corsHeaders = getCorsHeaders();

export function optionsResponse(req: Request) {
  return new Response('ok', { headers: getCorsHeaders(req) });
}

export function jsonResponse(data: unknown, status = 200, req?: Request) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...getCorsHeaders(req),
      'Content-Type': 'application/json',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
    },
  });
}

export function errorResponse(message: string, status = 400, code?: string, req?: Request) {
  return jsonResponse({ ok: false, error: message, code: code ?? 'BAD_REQUEST' }, status, req);
}

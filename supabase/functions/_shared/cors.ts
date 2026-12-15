/**
 * Strict CORS helper for Supabase Edge Functions.
 * Configure ALLOWED_ORIGINS as a comma-separated list of permitted origins
 * (e.g. "https://ekagra.in,https://www.ekagra.in,http://localhost:3000").
 */
export function buildCorsHeaders(req: Request, allowCredentials = true): Record<string, string> {
  const origin = req.headers.get('origin') || '';
  const configured = (Deno.env.get('ALLOWED_ORIGINS') || Deno.env.get('APP_URL') || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const isAllowed =
    Boolean(origin) &&
    (configured.includes(origin) ||
      /^http:\/\/localhost:\d+$/.test(origin) ||
      /^http:\/\/127\.0\.0\.1:\d+$/.test(origin));

  const headers: Record<string, string> = {
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    Vary: 'Origin',
  };

  if (isAllowed) {
    headers['Access-Control-Allow-Origin'] = origin;
    if (allowCredentials) {
      headers['Access-Control-Allow-Credentials'] = 'true';
    }
  } else if (configured.length > 0) {
    headers['Access-Control-Allow-Origin'] = configured[0];
  }

  return headers;
}

export function jsonResponse(
  req: Request,
  body: unknown,
  status = 200,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...buildCorsHeaders(req),
      'Content-Type': 'application/json',
    },
  });
}

export function handleCorsPreflight(req: Request): Response | null {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: buildCorsHeaders(req) });
  }
  return null;
}

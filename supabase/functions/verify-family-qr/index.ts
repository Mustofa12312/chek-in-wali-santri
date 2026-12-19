import { optionsResponse, errorResponse, jsonResponse } from '../_shared/cors.ts';
import { requireAuthenticatedUser } from '../_shared/supabase.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return optionsResponse(req);
  }
  if (req.method !== 'POST') {
    return errorResponse('Method not allowed', 405, 'METHOD_NOT_ALLOWED', req);
  }

  try {
    const auth = await requireAuthenticatedUser(req);
    if ('error' in auth) return errorResponse(auth.error, auth.status, 'UNAUTHORIZED', req);

    const { token, event_id } = await req.json();
    if (!token || !event_id) {
      return errorResponse('Parameter token dan event_id wajib diisi', 400, 'MISSING_PARAMS', req);
    }

    const { data, error } = await auth.userClient.rpc('verify_family_qr', {
      p_token: String(token),
      p_event_id: String(event_id),
    });

    if (error) return errorResponse(error.message, 400, 'RPC_ERROR', req);
    return jsonResponse(data, 200, req);
  } catch (err) {
    return errorResponse((err as Error).message || 'Gagal memvalidasi QR', 500, 'INTERNAL_ERROR', req);
  }
});

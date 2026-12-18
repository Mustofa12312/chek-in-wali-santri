import { corsHeaders, errorResponse, jsonResponse } from '../_shared/cors.ts';
import { requireAuthenticatedUser } from '../_shared/supabase.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return errorResponse('Method not allowed', 405);
  }

  try {
    const auth = await requireAuthenticatedUser(req);
    if ('error' in auth) return errorResponse(auth.error, auth.status, 'UNAUTHORIZED');

    const { token, event_id } = await req.json();
    if (!token || !event_id) {
      return errorResponse('Parameter token dan event_id wajib diisi', 400, 'MISSING_PARAMS');
    }

    const { data, error } = await auth.userClient.rpc('verify_family_qr', {
      p_token: String(token),
      p_event_id: String(event_id),
    });

    if (error) return errorResponse(error.message, 400, 'RPC_ERROR');
    return jsonResponse(data);
  } catch (err) {
    return errorResponse((err as Error).message || 'Gagal memvalidasi QR', 500, 'INTERNAL_ERROR');
  }
});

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
    if (auth.roleCode !== 'super_admin') {
      return errorResponse('Hanya Super Admin yang berwenang menonaktifkan QR', 403, 'FORBIDDEN', req);
    }

    const { family_id, reason } = await req.json();
    if (!family_id) {
      return errorResponse('Parameter family_id wajib diisi', 400, 'MISSING_PARAMS', req);
    }

    const { data, error } = await auth.userClient.rpc('revoke_family_qr_token', {
      p_family_id: family_id,
      p_reason: reason || 'Dinonaktifkan oleh Super Admin',
    });

    if (error) return errorResponse(error.message, 400, 'RPC_ERROR', req);
    return jsonResponse({ ok: true, ...data }, 200, req);
  } catch (err) {
    return errorResponse((err as Error).message || 'Gagal menonaktifkan QR', 500, 'INTERNAL_ERROR', req);
  }
});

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
    if (auth.roleCode !== 'super_admin') {
      return errorResponse('Hanya Super Admin yang berwenang menerbitkan QR', 403, 'FORBIDDEN');
    }

    const body = await req.json();
    if (body.mode === 'bulk_missing') {
      const { data, error } = await auth.userClient.rpc('generate_missing_family_qrs');
      if (error) return errorResponse(error.message, 400, 'RPC_ERROR');
      return jsonResponse({ ok: true, ...data });
    }

    if (!body.family_id) {
      return errorResponse('Parameter family_id wajib diisi', 400, 'MISSING_PARAMS');
    }

    const { data, error } = await auth.userClient.rpc('generate_family_qr_token', {
      p_family_id: body.family_id,
      p_reason: body.reason || 'Penerbitan QR oleh Super Admin',
    });

    if (error) return errorResponse(error.message, 400, 'RPC_ERROR');
    return jsonResponse({ ok: true, qr: data });
  } catch (err) {
    return errorResponse((err as Error).message || 'Gagal generate QR', 500, 'INTERNAL_ERROR');
  }
});

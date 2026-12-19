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

    const {
      event_id,
      location_id,
      token,
      guardian_ids,
      method = 'camera',
      override = false,
      override_reason = null,
    } = await req.json();

    if (!event_id || !location_id || !token || !Array.isArray(guardian_ids) || guardian_ids.length === 0) {
      return errorResponse('Data check-in tidak lengkap (acara, pos, token, dan wali wajib diisi)', 400, 'MISSING_PARAMS', req);
    }

    const { data, error } = await auth.userClient.rpc('perform_guardian_checkin', {
      p_event_id: event_id,
      p_location_id: location_id,
      p_token: String(token),
      p_guardian_ids: guardian_ids,
      p_method: method,
      p_override: Boolean(override),
      p_override_reason: override_reason,
    });

    if (error) return errorResponse(error.message, 400, 'RPC_ERROR', req);
    if (data && data.ok === false) {
      return jsonResponse(data, 422, req);
    }

    return jsonResponse(data, 200, req);
  } catch (err) {
    return errorResponse((err as Error).message || 'Gagal melakukan check-in', 500, 'INTERNAL_ERROR', req);
  }
});

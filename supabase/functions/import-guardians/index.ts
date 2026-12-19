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
      return errorResponse('Hanya Super Admin yang berwenang melakukan import data', 403, 'FORBIDDEN', req);
    }

    const { action, job_id, file_name, total_rows, rows, row_offset = 0 } = await req.json();

    if (action === 'start') {
      const { data: job, error } = await auth.userClient
        .from('import_jobs')
        .insert({
          file_name: file_name || 'import.xlsx',
          total_rows: Number(total_rows || 0),
          status: 'processing',
          created_by: auth.user.id,
          started_at: new Date().toISOString(),
        })
        .select('*')
        .single();

      if (error) return errorResponse(error.message, 400, 'DB_ERROR', req);
      return jsonResponse({ ok: true, job }, 200, req);
    }

    if (action === 'batch') {
      if (!job_id || !Array.isArray(rows)) {
        return errorResponse('Parameter job_id dan rows wajib diisi', 400, 'MISSING_PARAMS', req);
      }
      const { data, error } = await auth.userClient.rpc('import_guardians_batch', {
        p_job_id: job_id,
        p_rows: rows,
        p_row_offset: Number(row_offset || 0),
      });
      if (error) return errorResponse(error.message, 400, 'RPC_ERROR', req);
      return jsonResponse({ ok: true, ...data }, 200, req);
    }

    if (action === 'finish') {
      if (!job_id) return errorResponse('Parameter job_id wajib diisi', 400, 'MISSING_PARAMS', req);
      const { data: job, error } = await auth.userClient
        .from('import_jobs')
        .update({
          status: 'completed',
          completed_at: new Date().toISOString(),
        })
        .eq('id', job_id)
        .select('*')
        .single();

      if (error) return errorResponse(error.message, 400, 'DB_ERROR', req);

      await auth.userClient.rpc('write_audit_log', {
        p_action: 'IMPORT_GUARDIANS',
        p_entity_type: 'import_jobs',
        p_entity_id: job_id,
        p_summary: `Import ${job.file_name}: ${job.success_rows} berhasil, ${job.error_rows} gagal`,
        p_metadata: job,
      });

      return jsonResponse({ ok: true, job }, 200, req);
    }

    return errorResponse('Action tidak valid (start | batch | finish)', 400, 'INVALID_ACTION', req);
  } catch (err) {
    return errorResponse((err as Error).message || 'Gagal memproses import', 500, 'INTERNAL_ERROR', req);
  }
});

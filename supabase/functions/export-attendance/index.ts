import { optionsResponse, errorResponse, jsonResponse } from '../_shared/cors.ts';
import { fetchAllPages, requireAuthenticatedUser } from '../_shared/supabase.ts';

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
    if (!['super_admin', 'event_admin'].includes(auth.roleCode)) {
      return errorResponse('Tidak memiliki akses export laporan', 403, 'FORBIDDEN', req);
    }

    const { event_id, report_type = 'attendance' } = await req.json();
    if (!event_id) {
      return errorResponse('Parameter event_id wajib diisi', 400, 'MISSING_PARAMS', req);
    }

    const { data: event, error: evErr } = await auth.userClient
      .from('events')
      .select('*')
      .eq('id', event_id)
      .single();

    if (evErr || !event) {
      return errorResponse('Acara tidak ditemukan atau akses ditolak', 404, 'EVENT_NOT_FOUND', req);
    }

    if (report_type === 'absent') {
      const [eligible, presentRows] = await Promise.all([
        fetchAllPages(() =>
          auth.userClient
            .from('event_guardians')
            .select(`
              guardian_id,
              is_eligible,
              guardians!inner(
                id, full_name, relation_to_family, phone, is_active, deleted_at,
                families!inner(id, family_code, head_name, region, group_name)
              )
            `)
            .eq('event_id', event_id)
            .eq('is_eligible', true)
            .order('guardian_id', { ascending: true })
        ),
        fetchAllPages(() =>
          auth.userClient
            .from('attendance')
            .select('guardian_id')
            .eq('event_id', event_id)
            .neq('status', 'cancelled')
            .order('guardian_id', { ascending: true })
        ),
      ]);

      const presentSet = new Set(presentRows.map((r: { guardian_id: string }) => r.guardian_id));
      const absentList = eligible
        .filter((r: { guardian_id: string; guardians: { is_active: boolean; deleted_at: string | null } }) =>
          r.guardians?.is_active && !r.guardians?.deleted_at && !presentSet.has(r.guardian_id)
        )
        .map((r: any) => ({
          kode_keluarga: r.guardians.families.family_code,
          nama_keluarga: r.guardians.families.head_name,
          wilayah: r.guardians.families.region || '-',
          kelompok: r.guardians.families.group_name || '-',
          nama_wali: r.guardians.full_name,
          hubungan: r.guardians.relation_to_family,
          telepon: r.guardians.phone || '-',
          status: 'Belum Hadir',
        }));

      await auth.userClient.rpc('write_audit_log', {
        p_action: 'EXPORT_ABSENT_REPORT',
        p_entity_type: 'events',
        p_entity_id: event_id,
        p_summary: `Export daftar belum hadir acara ${event.code} (${absentList.length} wali)`,
        p_metadata: { count: absentList.length },
      });

      return jsonResponse({ ok: true, event, report_type, rows: absentList }, 200, req);
    }

    const attendanceRows = await fetchAllPages(() =>
      auth.userClient
        .from('attendance')
        .select(`
          id, checked_in_at, method, status, override_reason,
          guardians!inner(id, full_name, relation_to_family, phone),
          families!inner(id, family_code, head_name, region, group_name),
          checkin_locations(name, code),
          profiles:checked_in_by(full_name)
        `)
        .eq('event_id', event_id)
        .order('checked_in_at', { ascending: false })
    );

    const rows = attendanceRows.map((r: any) => ({
      waktu_checkin: r.checked_in_at,
      kode_keluarga: r.families.family_code,
      nama_keluarga: r.families.head_name,
      wilayah: r.families.region || '-',
      kelompok: r.families.group_name || '-',
      nama_wali: r.guardians.full_name,
      hubungan: r.guardians.relation_to_family,
      telepon: r.guardians.phone || '-',
      pos_registrasi: r.checkin_locations?.name || '-',
      petugas: r.profiles?.full_name || '-',
      metode: r.method,
      status: r.status,
    }));

    await auth.userClient.rpc('write_audit_log', {
      p_action: 'EXPORT_ATTENDANCE_REPORT',
      p_entity_type: 'events',
      p_entity_id: event_id,
      p_summary: `Export laporan kehadiran acara ${event.code} (${rows.length} baris)`,
      p_metadata: { count: rows.length },
    });

    return jsonResponse({ ok: true, event, report_type, rows }, 200, req);
  } catch (err) {
    return errorResponse((err as Error).message || 'Gagal mengekspor laporan', 500, 'INTERNAL_ERROR', req);
  }
});

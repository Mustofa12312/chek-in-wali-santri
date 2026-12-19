-- ============================================================================
-- Migration 003:
-- 1. Fix perform_guardian_checkin to allow atomic re-check-in if previous row
--    was 'cancelled' (while still preventing active duplicates under concurrency)
-- 2. Include 0-scan active locations in get_event_dashboard_stats
-- 3. Add app_settings table for Pesantren branding & uploaded logo
-- ============================================================================

-- 1. App Settings Table
CREATE TABLE IF NOT EXISTS public.app_settings (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_by UUID REFERENCES public.profiles(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;

CREATE POLICY app_settings_read_auth ON public.app_settings
  FOR SELECT TO authenticated USING (true);

CREATE POLICY app_settings_manage_admin ON public.app_settings
  FOR ALL TO authenticated
  USING (public.is_super_admin())
  WITH CHECK (public.is_super_admin());

INSERT INTO public.app_settings (key, value) VALUES
  ('branding', jsonb_build_object(
    'pesantren_name', 'Pondok Pesantren Milad 2 Abad',
    'pesantren_subtitle', 'Panitia Peringatan Milad 2 Abad',
    'logo_url', ''
  ))
ON CONFLICT (key) DO NOTHING;

-- 2. Fix perform_guardian_checkin: allow atomic re-check-in if existing row status = 'cancelled'
CREATE OR REPLACE FUNCTION public.perform_guardian_checkin(
  p_event_id UUID,
  p_location_id UUID,
  p_token TEXT,
  p_guardian_ids UUID[],
  p_method TEXT DEFAULT 'camera',
  p_override BOOLEAN DEFAULT false,
  p_override_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_role TEXT;
  v_event RECORD;
  v_qr RECORD;
  v_family RECORD;
  v_location RECORD;
  v_clean_token TEXT;
  v_gid UUID;
  v_guardian RECORD;
  v_eg RECORD;
  v_inserted_id UUID;
  v_existing RECORD;
  v_results JSONB := '[]'::jsonb;
  v_success_count INTEGER := 0;
  v_duplicate_count INTEGER := 0;
  v_rejected_count INTEGER := 0;
  v_has_pos_assignment BOOLEAN;
BEGIN
  v_role := public.get_my_role_code();
  IF v_role IS NULL OR v_role NOT IN ('super_admin', 'operator') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'FORBIDDEN', 'message', 'Hanya Super Admin atau Operator yang dapat melakukan check-in');
  END IF;

  IF p_guardian_ids IS NULL OR array_length(p_guardian_ids, 1) IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'NO_GUARDIAN_SELECTED', 'message', 'Pilih minimal satu wali yang hadir');
  END IF;

  IF v_role <> 'super_admin' THEN
    SELECT EXISTS (
      SELECT 1 FROM public.user_event_assignments uea
      WHERE uea.user_id = auth.uid()
        AND uea.event_id = p_event_id
        AND uea.is_active = true
        AND (uea.location_id IS NULL OR uea.location_id = p_location_id)
    ) INTO v_has_pos_assignment;

    IF NOT v_has_pos_assignment THEN
      RETURN jsonb_build_object('ok', false, 'code', 'POS_NOT_ASSIGNED', 'message', 'Operator tidak ditugaskan pada acara atau pos registrasi ini');
    END IF;
  END IF;

  SELECT * INTO v_location FROM public.checkin_locations WHERE id = p_location_id AND is_active = true;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'LOCATION_INVALID', 'message', 'Pos registrasi tidak ditemukan atau nonaktif');
  END IF;

  SELECT * INTO v_event FROM public.events WHERE id = p_event_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'EVENT_NOT_FOUND', 'message', 'Acara tidak ditemukan');
  END IF;

  IF NOT (p_override AND v_role = 'super_admin') THEN
    IF v_event.status <> 'active' THEN
      RETURN jsonb_build_object('ok', false, 'code', 'EVENT_NOT_ACTIVE', 'message', 'Acara belum dibuka untuk check-in (status: ' || v_event.status || ')');
    END IF;
    IF now() < v_event.checkin_open_at OR now() > v_event.checkin_close_at THEN
      RETURN jsonb_build_object('ok', false, 'code', 'OUTSIDE_SCHEDULE', 'message', 'Di luar jadwal check-in acara. Hubungi Super Admin untuk override.');
    END IF;
  END IF;

  v_clean_token := trim(COALESCE(p_token, ''));
  IF v_clean_token LIKE 'M2A:%' THEN
    v_clean_token := substr(v_clean_token, 5);
  END IF;

  SELECT * INTO v_qr FROM public.family_qr_codes WHERE token = v_clean_token LIMIT 1;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'QR_INVALID', 'message', 'Token QR tidak valid');
  END IF;

  IF v_qr.status <> 'active' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'QR_REVOKED', 'message', 'Token QR sudah dinonaktifkan atau diganti');
  END IF;

  SELECT * INTO v_family FROM public.families WHERE id = v_qr.family_id;
  IF NOT FOUND OR v_family.is_active = false OR v_family.deleted_at IS NOT NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'FAMILY_INACTIVE', 'message', 'Keluarga tidak aktif');
  END IF;

  FOR v_gid IN
    SELECT DISTINCT unnest(p_guardian_ids) AS gid ORDER BY gid
  LOOP
    SELECT * INTO v_guardian
    FROM public.guardians
    WHERE id = v_gid AND family_id = v_family.id AND deleted_at IS NULL;

    IF NOT FOUND OR v_guardian.is_active = false THEN
      v_rejected_count := v_rejected_count + 1;
      v_results := v_results || jsonb_build_array(jsonb_build_object(
        'guardian_id', v_gid,
        'full_name', COALESCE(v_guardian.full_name, 'Tidak dikenal'),
        'status', 'INVALID_GUARDIAN',
        'message', 'Wali tidak termasuk dalam keluarga ini atau nonaktif'
      ));
      CONTINUE;
    END IF;

    SELECT * INTO v_eg
    FROM public.event_guardians
    WHERE event_id = p_event_id AND guardian_id = v_gid;

    IF NOT FOUND OR v_eg.is_eligible = false THEN
      v_rejected_count := v_rejected_count + 1;
      v_results := v_results || jsonb_build_array(jsonb_build_object(
        'guardian_id', v_gid,
        'full_name', v_guardian.full_name,
        'status', 'NOT_ELIGIBLE',
        'message', COALESCE(v_eg.exclusion_reason, 'Wali tidak terdaftar sebagai peserta acara ini')
      ));
      CONTINUE;
    END IF;

    v_inserted_id := NULL;
    INSERT INTO public.attendance (
      event_id, guardian_id, family_id, qr_code_id, location_id,
      checked_in_by, checked_in_at, method, status, override_reason
    )
    VALUES (
      p_event_id, v_gid, v_family.id, v_qr.id, p_location_id,
      auth.uid(), now(),
      CASE WHEN p_method IN ('camera', 'usb_scanner', 'manual_override') THEN p_method ELSE 'camera' END,
      'present',
      CASE WHEN p_override AND v_role = 'super_admin' THEN COALESCE(p_override_reason, 'Super Admin Override') ELSE NULL END
    )
    ON CONFLICT (event_id, guardian_id) DO UPDATE
      SET family_id = EXCLUDED.family_id,
          qr_code_id = EXCLUDED.qr_code_id,
          location_id = EXCLUDED.location_id,
          checked_in_by = EXCLUDED.checked_in_by,
          checked_in_at = now(),
          method = EXCLUDED.method,
          status = 'present',
          override_reason = EXCLUDED.override_reason,
          updated_at = now()
      WHERE public.attendance.status = 'cancelled'
    RETURNING id INTO v_inserted_id;

    IF v_inserted_id IS NOT NULL THEN
      v_success_count := v_success_count + 1;
      v_results := v_results || jsonb_build_array(jsonb_build_object(
        'guardian_id', v_gid,
        'full_name', v_guardian.full_name,
        'relation_to_family', v_guardian.relation_to_family,
        'status', 'CHECKED_IN',
        'attendance_id', v_inserted_id,
        'checked_in_at', now(),
        'message', 'Check-in berhasil'
      ));
    ELSE
      SELECT a.id, a.checked_in_at, cl.name AS location_name
      INTO v_existing
      FROM public.attendance a
      LEFT JOIN public.checkin_locations cl ON cl.id = a.location_id
      WHERE a.event_id = p_event_id AND a.guardian_id = v_gid;

      v_duplicate_count := v_duplicate_count + 1;
      v_results := v_results || jsonb_build_array(jsonb_build_object(
        'guardian_id', v_gid,
        'full_name', v_guardian.full_name,
        'relation_to_family', v_guardian.relation_to_family,
        'status', 'ALREADY_CHECKED_IN',
        'attendance_id', v_existing.id,
        'checked_in_at', v_existing.checked_in_at,
        'location_name', v_existing.location_name,
        'message', 'Sudah check-in sebelumnya'
      ));
    END IF;
  END LOOP;

  IF v_success_count > 0 THEN
    PERFORM public.write_audit_log(
      'CHECKIN_GUARDIANS',
      'attendance',
      v_family.id::text,
      'Check-in ' || v_success_count || ' wali dari keluarga ' || v_family.head_name || ' pada ' || v_event.code,
      jsonb_build_object(
        'event_id', p_event_id,
        'location_id', p_location_id,
        'family_id', v_family.id,
        'method', p_method,
        'override', p_override,
        'results', v_results
      )
    );
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'code', CASE WHEN v_success_count > 0 THEN 'CHECKIN_PROCESSED' ELSE 'NO_NEW_CHECKIN' END,
    'family', jsonb_build_object('id', v_family.id, 'family_code', v_family.family_code, 'head_name', v_family.head_name),
    'event_id', p_event_id,
    'location_name', v_location.name,
    'summary', jsonb_build_object(
      'checked_in', v_success_count,
      'already_checked_in', v_duplicate_count,
      'rejected', v_rejected_count
    ),
    'results', v_results
  );
END;
$$;

-- 3. Update get_event_dashboard_stats to include 0-check-in active locations
CREATE OR REPLACE FUNCTION public.get_event_dashboard_stats(
  p_event_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_role TEXT;
  v_total_families BIGINT;
  v_total_eligible BIGINT;
  v_present_count BIGINT;
  v_absent_count BIGINT;
  v_pct NUMERIC;
  v_by_location JSONB;
  v_by_operator JSONB;
  v_hourly_trend JSONB;
  v_recent_scans JSONB;
  v_event_breakdown JSONB;
BEGIN
  v_role := public.get_my_role_code();
  IF v_role IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  IF p_event_id IS NOT NULL AND NOT public.has_event_access(p_event_id) THEN
    RAISE EXCEPTION 'Anda tidak memiliki akses ke acara ini';
  END IF;

  SELECT COUNT(*) INTO v_total_families
  FROM public.families f
  WHERE f.is_active = true AND f.deleted_at IS NULL;

  IF p_event_id IS NOT NULL THEN
    SELECT COUNT(*)
    INTO v_total_eligible
    FROM public.event_guardians eg
    JOIN public.guardians g ON g.id = eg.guardian_id
    WHERE eg.event_id = p_event_id
      AND eg.is_eligible = true
      AND g.is_active = true
      AND g.deleted_at IS NULL;

    SELECT COUNT(*)
    INTO v_present_count
    FROM public.attendance a
    WHERE a.event_id = p_event_id
      AND a.status <> 'cancelled';
  ELSE
    SELECT COUNT(*)
    INTO v_total_eligible
    FROM public.guardians g
    JOIN public.families f ON f.id = g.family_id
    WHERE g.is_active = true AND g.deleted_at IS NULL AND f.is_active = true AND f.deleted_at IS NULL;

    SELECT COUNT(*)
    INTO v_present_count
    FROM public.attendance a
    WHERE a.status <> 'cancelled'
      AND (public.is_super_admin() OR public.has_event_access(a.event_id));
  END IF;

  v_absent_count := GREATEST(v_total_eligible - v_present_count, 0);
  v_pct := CASE WHEN v_total_eligible > 0 THEN ROUND((v_present_count::numeric / v_total_eligible::numeric) * 100, 1) ELSE 0 END;

  -- Per-location breakdown including active locations with 0 check-ins
  SELECT COALESCE(jsonb_agg(row_to_json(t)), '[]'::jsonb) INTO v_by_location
  FROM (
    SELECT
      cl.name AS location_name,
      COUNT(a.id) AS total_checkins
    FROM public.checkin_locations cl
    LEFT JOIN public.attendance a
      ON a.location_id = cl.id
      AND a.status <> 'cancelled'
      AND (p_event_id IS NULL OR a.event_id = p_event_id)
      AND (public.is_super_admin() OR public.has_event_access(a.event_id))
    WHERE cl.is_active = true
      AND (p_event_id IS NULL OR cl.event_id IS NULL OR cl.event_id = p_event_id)
      AND (public.is_super_admin() OR cl.event_id IS NULL OR public.has_event_access(cl.event_id))
    GROUP BY cl.id, cl.name
    ORDER BY total_checkins DESC, cl.name ASC
  ) t;

  SELECT COALESCE(jsonb_agg(row_to_json(t)), '[]'::jsonb) INTO v_by_operator
  FROM (
    SELECT
      COALESCE(p.full_name, 'Sistem') AS operator_name,
      COUNT(a.id) AS total_checkins
    FROM public.attendance a
    LEFT JOIN public.profiles p ON p.id = a.checked_in_by
    WHERE a.status <> 'cancelled'
      AND (p_event_id IS NULL OR a.event_id = p_event_id)
      AND (public.is_super_admin() OR public.has_event_access(a.event_id))
    GROUP BY p.full_name
    ORDER BY total_checkins DESC
    LIMIT 10
  ) t;

  SELECT COALESCE(jsonb_agg(row_to_json(t) ORDER BY t.hour_slot), '[]'::jsonb) INTO v_hourly_trend
  FROM (
    SELECT
      to_char(a.checked_in_at AT TIME ZONE 'Asia/Jakarta', 'HH24:00') AS hour_slot,
      COUNT(*) AS total
    FROM public.attendance a
    WHERE a.status <> 'cancelled'
      AND (p_event_id IS NULL OR a.event_id = p_event_id)
      AND (public.is_super_admin() OR public.has_event_access(a.event_id))
    GROUP BY 1
  ) t;

  SELECT COALESCE(jsonb_agg(row_to_json(t)), '[]'::jsonb) INTO v_recent_scans
  FROM (
    SELECT
      a.id,
      a.checked_in_at,
      a.method,
      g.full_name AS guardian_name,
      g.relation_to_family,
      f.family_code,
      f.head_name AS family_name,
      e.name AS event_name,
      cl.name AS location_name,
      op.full_name AS operator_name
    FROM public.attendance a
    JOIN public.guardians g ON g.id = a.guardian_id
    JOIN public.families f ON f.id = a.family_id
    JOIN public.events e ON e.id = a.event_id
    LEFT JOIN public.checkin_locations cl ON cl.id = a.location_id
    LEFT JOIN public.profiles op ON op.id = a.checked_in_by
    WHERE a.status <> 'cancelled'
      AND (p_event_id IS NULL OR a.event_id = p_event_id)
      AND (public.is_super_admin() OR public.has_event_access(a.event_id))
    ORDER BY a.checked_in_at DESC
    LIMIT 15
  ) t;

  SELECT COALESCE(jsonb_agg(row_to_json(t)), '[]'::jsonb) INTO v_event_breakdown
  FROM (
    SELECT
      e.id,
      e.code,
      e.name,
      e.status,
      e.start_date,
      COUNT(DISTINCT CASE WHEN eg.is_eligible = true AND g.is_active = true AND g.deleted_at IS NULL THEN eg.guardian_id END) AS total_registered,
      COUNT(DISTINCT CASE WHEN a.status <> 'cancelled' THEN a.guardian_id END) AS total_present
    FROM public.events e
    LEFT JOIN public.event_guardians eg ON eg.event_id = e.id
    LEFT JOIN public.guardians g ON g.id = eg.guardian_id
    LEFT JOIN public.attendance a ON a.event_id = e.id AND a.guardian_id = eg.guardian_id
    WHERE public.has_event_access(e.id)
    GROUP BY e.id, e.code, e.name, e.status, e.start_date
    ORDER BY e.start_date ASC
  ) t;

  RETURN jsonb_build_object(
    'total_families', v_total_families,
    'total_registered', v_total_eligible,
    'total_present', v_present_count,
    'total_absent', v_absent_count,
    'percentage', v_pct,
    'by_location', v_by_location,
    'by_operator', v_by_operator,
    'hourly_trend', v_hourly_trend,
    'recent_scans', v_recent_scans,
    'event_breakdown', v_event_breakdown
  );
END;
$$;

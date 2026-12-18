-- ============================================================================
-- Batch Import RPC (500-1000 rows/batch), Bulk QR Generation, Attendance
-- Correction with Audit Log, and Storage Bucket Setup
-- ============================================================================

CREATE OR REPLACE FUNCTION public.import_guardians_batch(
  p_job_id UUID,
  p_rows JSONB,
  p_row_offset INTEGER DEFAULT 0
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_role TEXT;
  v_item JSONB;
  v_idx INTEGER := 0;
  v_row_num INTEGER;
  v_family_code TEXT;
  v_head_name TEXT;
  v_region TEXT;
  v_group_name TEXT;
  v_family_address TEXT;
  v_family_phone TEXT;
  v_guardian_name TEXT;
  v_relation TEXT;
  v_guardian_phone TEXT;
  v_guardian_identity TEXT;
  v_guardian_gender TEXT;
  v_student_nis TEXT;
  v_student_name TEXT;
  v_student_class TEXT;
  v_student_dorm TEXT;
  v_student_gender TEXT;
  v_family_id UUID;
  v_guardian_id UUID;
  v_student_id UUID;
  v_batch_success INTEGER := 0;
  v_batch_error INTEGER := 0;
  v_qr_created INTEGER := 0;
  v_has_active_qr BOOLEAN;
BEGIN
  v_role := public.get_my_role_code();
  IF v_role NOT IN ('super_admin') THEN
    RAISE EXCEPTION 'Hanya Super Admin yang dapat melakukan import data';
  END IF;

  IF p_rows IS NULL OR jsonb_typeof(p_rows) <> 'array' THEN
    RAISE EXCEPTION 'Payload baris import harus berupa JSON array';
  END IF;

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_rows)
  LOOP
    v_idx := v_idx + 1;
    v_row_num := COALESCE((v_item->>'_row_number')::integer, p_row_offset + v_idx);

    v_family_code := upper(trim(COALESCE(v_item->>'family_code', '')));
    v_head_name := trim(COALESCE(v_item->>'head_name', ''));
    v_region := NULLIF(trim(COALESCE(v_item->>'region', '')), '');
    v_group_name := NULLIF(trim(COALESCE(v_item->>'group_name', '')), '');
    v_family_address := NULLIF(trim(COALESCE(v_item->>'address', '')), '');
    v_family_phone := NULLIF(trim(COALESCE(v_item->>'family_phone', '')), '');

    v_guardian_name := trim(COALESCE(v_item->>'guardian_name', ''));
    v_relation := lower(trim(COALESCE(v_item->>'relation_to_family', 'wali')));
    v_guardian_phone := NULLIF(trim(COALESCE(v_item->>'guardian_phone', '')), '');
    v_guardian_identity := NULLIF(trim(COALESCE(v_item->>'identity_number', '')), '');
    v_guardian_gender := upper(NULLIF(trim(COALESCE(v_item->>'guardian_gender', '')), ''));

    v_student_nis := NULLIF(trim(COALESCE(v_item->>'student_nis', '')), '');
    v_student_name := NULLIF(trim(COALESCE(v_item->>'student_name', '')), '');
    v_student_class := NULLIF(trim(COALESCE(v_item->>'student_class', '')), '');
    v_student_dorm := NULLIF(trim(COALESCE(v_item->>'student_dormitory', '')), '');
    v_student_gender := upper(NULLIF(trim(COALESCE(v_item->>'student_gender', '')), ''));

    -- Validation checks
    IF v_family_code = '' THEN
      INSERT INTO public.import_errors (import_job_id, row_number, column_name, error_message, raw_data)
      VALUES (p_job_id, v_row_num, 'kode_keluarga', 'Kode keluarga wajib diisi', v_item);
      v_batch_error := v_batch_error + 1;
      CONTINUE;
    END IF;

    IF v_head_name = '' THEN
      v_head_name := COALESCE(NULLIF(v_guardian_name, ''), 'Keluarga ' || v_family_code);
    END IF;

    IF v_guardian_name = '' THEN
      INSERT INTO public.import_errors (import_job_id, row_number, column_name, error_message, raw_data)
      VALUES (p_job_id, v_row_num, 'nama_wali', 'Nama wali wajib diisi', v_item);
      v_batch_error := v_batch_error + 1;
      CONTINUE;
    END IF;

    IF v_relation NOT IN ('ayah', 'ibu', 'wali', 'saudara') THEN
      INSERT INTO public.import_errors (import_job_id, row_number, column_name, error_message, raw_data)
      VALUES (p_job_id, v_row_num, 'hubungan_wali', 'Hubungan wali harus ayah, ibu, wali, atau saudara', v_item);
      v_batch_error := v_batch_error + 1;
      CONTINUE;
    END IF;

    IF v_guardian_gender IS NOT NULL AND v_guardian_gender NOT IN ('L', 'P') THEN
      v_guardian_gender := NULL;
    END IF;
    IF v_student_gender IS NOT NULL AND v_student_gender NOT IN ('L', 'P') THEN
      v_student_gender := NULL;
    END IF;

    BEGIN
      -- Upsert family
      INSERT INTO public.families (family_code, head_name, region, group_name, address, phone, is_active)
      VALUES (v_family_code, v_head_name, v_region, v_group_name, v_family_address, COALESCE(v_family_phone, v_guardian_phone), true)
      ON CONFLICT (family_code) DO UPDATE
      SET head_name = COALESCE(NULLIF(EXCLUDED.head_name, ''), public.families.head_name),
          region = COALESCE(EXCLUDED.region, public.families.region),
          group_name = COALESCE(EXCLUDED.group_name, public.families.group_name),
          address = COALESCE(EXCLUDED.address, public.families.address),
          phone = COALESCE(EXCLUDED.phone, public.families.phone),
          is_active = true,
          deleted_at = NULL
      RETURNING id INTO v_family_id;

      -- Ensure family has 1 active 256-bit QR code
      SELECT EXISTS (
        SELECT 1 FROM public.family_qr_codes WHERE family_id = v_family_id AND status = 'active'
      ) INTO v_has_active_qr;

      IF NOT v_has_active_qr THEN
        INSERT INTO public.family_qr_codes (family_id, token, status, issued_by)
        VALUES (v_family_id, encode(gen_random_bytes(32), 'hex'), 'active', auth.uid());
        v_qr_created := v_qr_created + 1;
      END IF;

      -- Upsert guardian
      v_guardian_id := NULL;
      IF v_guardian_identity IS NOT NULL THEN
        SELECT id INTO v_guardian_id FROM public.guardians WHERE identity_number = v_guardian_identity LIMIT 1;
      END IF;
      IF v_guardian_id IS NULL THEN
        SELECT id INTO v_guardian_id
        FROM public.guardians
        WHERE family_id = v_family_id
          AND lower(full_name) = lower(v_guardian_name)
          AND relation_to_family = v_relation
        LIMIT 1;
      END IF;

      IF v_guardian_id IS NULL THEN
        INSERT INTO public.guardians (
          family_id, identity_number, full_name, relation_to_family, gender, phone, address, is_active
        )
        VALUES (
          v_family_id, v_guardian_identity, v_guardian_name, v_relation, v_guardian_gender, v_guardian_phone, v_family_address, true
        )
        RETURNING id INTO v_guardian_id;
      ELSE
        UPDATE public.guardians
        SET family_id = v_family_id,
            full_name = v_guardian_name,
            relation_to_family = v_relation,
            gender = COALESCE(v_guardian_gender, gender),
            phone = COALESCE(v_guardian_phone, phone),
            address = COALESCE(v_family_address, address),
            is_active = true,
            deleted_at = NULL
        WHERE id = v_guardian_id;
      END IF;

      -- Upsert student & link if NIS is provided
      IF v_student_nis IS NOT NULL THEN
        IF v_student_name IS NULL THEN
          INSERT INTO public.import_errors (import_job_id, row_number, column_name, error_message, raw_data)
          VALUES (p_job_id, v_row_num, 'nama_santri', 'Nama santri wajib diisi jika NIS diisi', v_item);
          v_batch_error := v_batch_error + 1;
          CONTINUE;
        END IF;

        INSERT INTO public.students (nis, full_name, class_name, dormitory, region, group_name, gender, is_active)
        VALUES (v_student_nis, v_student_name, v_student_class, v_student_dorm, v_region, v_group_name, v_student_gender, true)
        ON CONFLICT (nis) DO UPDATE
        SET full_name = EXCLUDED.full_name,
            class_name = COALESCE(EXCLUDED.class_name, public.students.class_name),
            dormitory = COALESCE(EXCLUDED.dormitory, public.students.dormitory),
            region = COALESCE(EXCLUDED.region, public.students.region),
            group_name = COALESCE(EXCLUDED.group_name, public.students.group_name),
            gender = COALESCE(EXCLUDED.gender, public.students.gender),
            is_active = true,
            deleted_at = NULL
        RETURNING id INTO v_student_id;

        INSERT INTO public.student_guardians (student_id, guardian_id, relationship_label, is_primary)
        VALUES (v_student_id, v_guardian_id, initcap(v_relation), (v_relation = 'ayah'))
        ON CONFLICT (student_id, guardian_id) DO NOTHING;
      END IF;

      v_batch_success := v_batch_success + 1;
    EXCEPTION WHEN OTHERS THEN
      INSERT INTO public.import_errors (import_job_id, row_number, column_name, error_message, raw_data)
      VALUES (p_job_id, v_row_num, 'database', SQLERRM, v_item);
      v_batch_error := v_batch_error + 1;
    END;
  END LOOP;

  UPDATE public.import_jobs
  SET processed_rows = processed_rows + v_idx,
      success_rows = success_rows + v_batch_success,
      error_rows = error_rows + v_batch_error
  WHERE id = p_job_id;

  RETURN jsonb_build_object(
    'processed', v_idx,
    'success', v_batch_success,
    'errors', v_batch_error,
    'qr_created', v_qr_created
  );
END;
$$;

-- Bulk generate missing active QR codes for all active families
CREATE OR REPLACE FUNCTION public.generate_missing_family_qrs()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_role TEXT;
  v_count INTEGER := 0;
BEGIN
  v_role := public.get_my_role_code();
  IF v_role <> 'super_admin' THEN
    RAISE EXCEPTION 'Hanya Super Admin yang berwenang melakukan generate QR massal';
  END IF;

  INSERT INTO public.family_qr_codes (family_id, token, status, issued_by)
  SELECT f.id, encode(gen_random_bytes(32), 'hex'), 'active', auth.uid()
  FROM public.families f
  WHERE f.is_active = true
    AND f.deleted_at IS NULL
    AND NOT EXISTS (
      SELECT 1 FROM public.family_qr_codes q WHERE q.family_id = f.id AND q.status = 'active'
    );

  GET DIAGNOSTICS v_count = ROW_COUNT;

  IF v_count > 0 THEN
    PERFORM public.write_audit_log(
      'BULK_GENERATE_QR',
      'family_qr_codes',
      NULL,
      'Generate QR massal untuk ' || v_count || ' keluarga',
      jsonb_build_object('generated_count', v_count)
    );
  END IF;

  RETURN jsonb_build_object('generated_count', v_count);
END;
$$;

-- Authorized attendance correction with mandatory audit log (PRD 12)
CREATE OR REPLACE FUNCTION public.correct_attendance_record(
  p_attendance_id UUID,
  p_new_status TEXT,
  p_reason TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_role TEXT;
  v_att RECORD;
BEGIN
  v_role := public.get_my_role_code();
  SELECT * INTO v_att FROM public.attendance WHERE id = p_attendance_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Data kehadiran tidak ditemukan';
  END IF;

  IF v_role <> 'super_admin' AND NOT (v_role = 'event_admin' AND public.has_event_access(v_att.event_id)) THEN
    RAISE EXCEPTION 'Anda tidak memiliki izin koreksi kehadiran';
  END IF;

  IF p_new_status NOT IN ('present', 'corrected', 'cancelled') THEN
    RAISE EXCEPTION 'Status koreksi tidak valid';
  END IF;

  IF trim(COALESCE(p_reason, '')) = '' THEN
    RAISE EXCEPTION 'Alasan koreksi wajib diisi';
  END IF;

  UPDATE public.attendance
  SET status = p_new_status,
      override_reason = trim(p_reason),
      updated_at = now()
  WHERE id = p_attendance_id;

  PERFORM public.write_audit_log(
    'CORRECT_ATTENDANCE',
    'attendance',
    p_attendance_id::text,
    'Koreksi kehadiran menjadi ' || p_new_status || ': ' || trim(p_reason),
    jsonb_build_object('previous_status', v_att.status, 'new_status', p_new_status, 'reason', trim(p_reason), 'event_id', v_att.event_id, 'guardian_id', v_att.guardian_id)
  );

  RETURN jsonb_build_object('ok', true, 'id', p_attendance_id, 'status', p_new_status);
END;
$$;

-- Storage bucket for logos, templates & exports
INSERT INTO storage.buckets (id, name, public)
VALUES ('assets', 'assets', true)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY assets_public_read ON storage.objects
  FOR SELECT TO public USING (bucket_id = 'assets');

CREATE POLICY assets_admin_write ON storage.objects
  FOR ALL TO authenticated
  USING (bucket_id = 'assets' AND public.is_super_admin())
  WITH CHECK (bucket_id = 'assets' AND public.is_super_admin());

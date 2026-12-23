-- ============================================================================
-- Migration 004: Security Hardening & Soft-Delete RPCs
-- 1. Prevent actor_id spoofing on direct audit_logs inserts
-- 2. Restrict hard DELETE on master data tables to super_admin only
-- 3. Add soft_delete_family & soft_delete_guardian RPCs preserving attendance
-- ============================================================================

-- 1. Tighten audit_logs INSERT policy (prevent actor_id spoofing)
DROP POLICY IF EXISTS audit_logs_insert_auth ON public.audit_logs;
CREATE POLICY audit_logs_insert_auth ON public.audit_logs
  FOR INSERT TO authenticated
  WITH CHECK (
    public.get_my_role_code() IS NOT NULL
    AND (actor_id IS NULL OR actor_id = auth.uid())
  );

-- 2. Restrict hard DELETE on master data to super_admin only
DROP POLICY IF EXISTS families_manage ON public.families;
CREATE POLICY families_insert_update ON public.families
  FOR INSERT TO authenticated
  WITH CHECK (public.get_my_role_code() IN ('super_admin', 'event_admin'));
CREATE POLICY families_update ON public.families
  FOR UPDATE TO authenticated
  USING (public.get_my_role_code() IN ('super_admin', 'event_admin'))
  WITH CHECK (public.get_my_role_code() IN ('super_admin', 'event_admin'));
CREATE POLICY families_delete_admin ON public.families
  FOR DELETE TO authenticated
  USING (public.is_super_admin());

DROP POLICY IF EXISTS guardians_manage ON public.guardians;
CREATE POLICY guardians_insert ON public.guardians
  FOR INSERT TO authenticated
  WITH CHECK (public.get_my_role_code() IN ('super_admin', 'event_admin'));
CREATE POLICY guardians_update ON public.guardians
  FOR UPDATE TO authenticated
  USING (public.get_my_role_code() IN ('super_admin', 'event_admin'))
  WITH CHECK (public.get_my_role_code() IN ('super_admin', 'event_admin'));
CREATE POLICY guardians_delete_admin ON public.guardians
  FOR DELETE TO authenticated
  USING (public.is_super_admin());

DROP POLICY IF EXISTS students_manage ON public.students;
CREATE POLICY students_insert ON public.students
  FOR INSERT TO authenticated
  WITH CHECK (public.get_my_role_code() IN ('super_admin', 'event_admin'));
CREATE POLICY students_update ON public.students
  FOR UPDATE TO authenticated
  USING (public.get_my_role_code() IN ('super_admin', 'event_admin'))
  WITH CHECK (public.get_my_role_code() IN ('super_admin', 'event_admin'));
CREATE POLICY students_delete_admin ON public.students
  FOR DELETE TO authenticated
  USING (public.is_super_admin());

-- 3. Soft-delete RPCs (preserves attendance history per PRD Section 5)
CREATE OR REPLACE FUNCTION public.soft_delete_family(
  p_family_id UUID,
  p_reason TEXT DEFAULT 'Dihapus (soft delete) oleh Admin'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role TEXT;
  v_family RECORD;
BEGIN
  v_role := public.get_my_role_code();
  IF v_role IS NULL OR v_role NOT IN ('super_admin', 'event_admin') THEN
    RAISE EXCEPTION 'Tidak memiliki kewenangan menghapus data keluarga';
  END IF;

  SELECT * INTO v_family FROM public.families WHERE id = p_family_id AND deleted_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Keluarga tidak ditemukan atau sudah dihapus';
  END IF;

  UPDATE public.families
  SET is_active = false, deleted_at = now(), updated_at = now()
  WHERE id = p_family_id;

  UPDATE public.guardians
  SET is_active = false, deleted_at = now(), updated_at = now()
  WHERE family_id = p_family_id AND deleted_at IS NULL;

  UPDATE public.family_qr_codes
  SET status = 'revoked',
      revoked_at = now(),
      revoked_by = auth.uid(),
      revoked_reason = COALESCE(p_reason, 'Keluarga dihapus (soft delete)')
  WHERE family_id = p_family_id AND status = 'active';

  PERFORM public.write_audit_log(
    'SOFT_DELETE_FAMILY',
    'families',
    p_family_id::text,
    'Soft delete keluarga ' || v_family.head_name || ' (' || v_family.family_code || ')',
    jsonb_build_object('reason', p_reason)
  );

  RETURN jsonb_build_object('ok', true, 'family_id', p_family_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.soft_delete_guardian(
  p_guardian_id UUID,
  p_reason TEXT DEFAULT 'Dihapus (soft delete) oleh Admin'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role TEXT;
  v_guardian RECORD;
BEGIN
  v_role := public.get_my_role_code();
  IF v_role IS NULL OR v_role NOT IN ('super_admin', 'event_admin') THEN
    RAISE EXCEPTION 'Tidak memiliki kewenangan menghapus data wali';
  END IF;

  SELECT * INTO v_guardian FROM public.guardians WHERE id = p_guardian_id AND deleted_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Wali tidak ditemukan atau sudah dihapus';
  END IF;

  UPDATE public.guardians
  SET is_active = false, deleted_at = now(), updated_at = now()
  WHERE id = p_guardian_id;

  PERFORM public.write_audit_log(
    'SOFT_DELETE_GUARDIAN',
    'guardians',
    p_guardian_id::text,
    'Soft delete wali ' || v_guardian.full_name,
    jsonb_build_object('reason', p_reason, 'family_id', v_guardian.family_id)
  );

  RETURN jsonb_build_object('ok', true, 'guardian_id', p_guardian_id);
END;
$$;

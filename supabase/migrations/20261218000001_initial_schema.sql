-- ============================================================================
-- Milad 2 Abad – Guardian Attendance Management System
-- Initial Schema, Constraints, Indexes, Triggers, RLS, and Atomic RPCs
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. Roles & User Profiles
-- ----------------------------------------------------------------------------
CREATE TABLE public.roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE CHECK (code IN ('super_admin', 'event_admin', 'operator')),
  name TEXT NOT NULL,
  description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO public.roles (code, name, description) VALUES
  ('super_admin', 'Super Admin', 'Akses penuh seluruh sistem, pengguna, master data, acara, QR, dan laporan'),
  ('event_admin', 'Admin Acara', 'Monitoring, manajemen peserta, dan laporan untuk acara yang ditugaskan'),
  ('operator', 'Operator Registrasi', 'Pemindaian QR dan check-in individu wali pada pos registrasi yang ditugaskan')
ON CONFLICT (code) DO NOTHING;

CREATE TABLE public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  role_id UUID NOT NULL REFERENCES public.roles(id),
  full_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  phone TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_profiles_role_id ON public.profiles(role_id);
CREATE INDEX idx_profiles_active ON public.profiles(is_active);

-- ----------------------------------------------------------------------------
-- 2. Events, Check-in Locations & User Assignments
-- ----------------------------------------------------------------------------
CREATE TABLE public.events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  checkin_open_at TIMESTAMPTZ NOT NULL,
  checkin_close_at TIMESTAMPTZ NOT NULL,
  location TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'scheduled', 'active', 'completed', 'cancelled')),
  allow_override BOOLEAN NOT NULL DEFAULT false,
  created_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_event_dates CHECK (end_date >= start_date),
  CONSTRAINT chk_event_checkin_window CHECK (checkin_close_at > checkin_open_at)
);

CREATE INDEX idx_events_status ON public.events(status);
CREATE INDEX idx_events_dates ON public.events(start_date, end_date);

CREATE TABLE public.checkin_locations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID REFERENCES public.events(id) ON DELETE CASCADE,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_checkin_locations_event ON public.checkin_locations(event_id);

CREATE TABLE public.user_event_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  event_id UUID NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  location_id UUID REFERENCES public.checkin_locations(id) ON DELETE SET NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  assigned_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX uq_user_event_location ON public.user_event_assignments(user_id, event_id, COALESCE(location_id, '00000000-0000-0000-0000-000000000000'::uuid));
CREATE INDEX idx_uea_user ON public.user_event_assignments(user_id);
CREATE INDEX idx_uea_event ON public.user_event_assignments(event_id);

-- ----------------------------------------------------------------------------
-- 3. Families, Guardians, Students & Relations
-- ----------------------------------------------------------------------------
CREATE TABLE public.families (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  family_code TEXT NOT NULL UNIQUE,
  head_name TEXT NOT NULL,
  region TEXT,
  group_name TEXT,
  address TEXT,
  phone TEXT,
  notes TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_families_head_name ON public.families(head_name);
CREATE INDEX idx_families_region_group ON public.families(region, group_name);
CREATE INDEX idx_families_active ON public.families(is_active) WHERE deleted_at IS NULL;

CREATE TABLE public.guardians (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  family_id UUID NOT NULL REFERENCES public.families(id) ON DELETE RESTRICT,
  identity_number TEXT UNIQUE,
  full_name TEXT NOT NULL,
  relation_to_family TEXT NOT NULL DEFAULT 'wali' CHECK (relation_to_family IN ('ayah', 'ibu', 'wali', 'saudara')),
  gender TEXT CHECK (gender IN ('L', 'P')),
  phone TEXT,
  email TEXT,
  address TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_guardians_family_id ON public.guardians(family_id);
CREATE INDEX idx_guardians_full_name ON public.guardians(full_name);
CREATE INDEX idx_guardians_active ON public.guardians(is_active) WHERE deleted_at IS NULL;

CREATE TABLE public.students (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nis TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  class_name TEXT,
  dormitory TEXT,
  region TEXT,
  group_name TEXT,
  gender TEXT CHECK (gender IN ('L', 'P')),
  is_active BOOLEAN NOT NULL DEFAULT true,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_students_full_name ON public.students(full_name);
CREATE INDEX idx_students_nis ON public.students(nis);

CREATE TABLE public.student_guardians (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  guardian_id UUID NOT NULL REFERENCES public.guardians(id) ON DELETE CASCADE,
  relationship_label TEXT NOT NULL DEFAULT 'Wali',
  is_primary BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (student_id, guardian_id)
);

CREATE INDEX idx_sg_student ON public.student_guardians(student_id);
CREATE INDEX idx_sg_guardian ON public.student_guardians(guardian_id);

-- ----------------------------------------------------------------------------
-- 4. Family QR Codes (1 Active QR per Family, >=256-bit random token)
-- ----------------------------------------------------------------------------
CREATE TABLE public.family_qr_codes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  family_id UUID NOT NULL REFERENCES public.families(id) ON DELETE RESTRICT,
  token TEXT NOT NULL UNIQUE CHECK (char_length(token) >= 64),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'revoked', 'replaced')),
  issued_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  revoked_at TIMESTAMPTZ,
  revoked_reason TEXT,
  issued_by UUID REFERENCES public.profiles(id),
  revoked_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Enforce strictly at most ONE active QR per family
CREATE UNIQUE INDEX uq_family_qr_active ON public.family_qr_codes(family_id) WHERE status = 'active';
CREATE INDEX idx_fqr_token ON public.family_qr_codes(token);
CREATE INDEX idx_fqr_family_status ON public.family_qr_codes(family_id, status);

-- ----------------------------------------------------------------------------
-- 5. Event Guardians (Eligibility) & Individual Attendance
-- ----------------------------------------------------------------------------
CREATE TABLE public.event_guardians (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  guardian_id UUID NOT NULL REFERENCES public.guardians(id) ON DELETE RESTRICT,
  is_eligible BOOLEAN NOT NULL DEFAULT true,
  exclusion_reason TEXT,
  updated_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (event_id, guardian_id)
);

CREATE INDEX idx_eg_event_eligible ON public.event_guardians(event_id, is_eligible);
CREATE INDEX idx_eg_guardian ON public.event_guardians(guardian_id);

CREATE TABLE public.attendance (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID NOT NULL REFERENCES public.events(id) ON DELETE RESTRICT,
  guardian_id UUID NOT NULL REFERENCES public.guardians(id) ON DELETE RESTRICT,
  family_id UUID NOT NULL REFERENCES public.families(id) ON DELETE RESTRICT,
  qr_code_id UUID REFERENCES public.family_qr_codes(id) ON DELETE RESTRICT,
  location_id UUID REFERENCES public.checkin_locations(id) ON DELETE RESTRICT,
  checked_in_by UUID REFERENCES public.profiles(id) ON DELETE RESTRICT,
  checked_in_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  method TEXT NOT NULL DEFAULT 'camera' CHECK (method IN ('camera', 'usb_scanner', 'manual_override')),
  status TEXT NOT NULL DEFAULT 'present' CHECK (status IN ('present', 'corrected', 'cancelled')),
  override_reason TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (event_id, guardian_id)
);

CREATE INDEX idx_attendance_event_time ON public.attendance(event_id, checked_in_at DESC);
CREATE INDEX idx_attendance_family ON public.attendance(family_id);
CREATE INDEX idx_attendance_location ON public.attendance(location_id);
CREATE INDEX idx_attendance_operator ON public.attendance(checked_in_by);

-- ----------------------------------------------------------------------------
-- 6. Import Jobs, Import Errors & Audit Logs
-- ----------------------------------------------------------------------------
CREATE TABLE public.import_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  file_name TEXT NOT NULL,
  total_rows INTEGER NOT NULL DEFAULT 0,
  processed_rows INTEGER NOT NULL DEFAULT 0,
  success_rows INTEGER NOT NULL DEFAULT 0,
  error_rows INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'completed', 'failed')),
  created_by UUID REFERENCES public.profiles(id),
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.import_errors (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  import_job_id UUID NOT NULL REFERENCES public.import_jobs(id) ON DELETE CASCADE,
  row_number INTEGER NOT NULL,
  column_name TEXT,
  error_message TEXT NOT NULL,
  raw_data JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_import_errors_job ON public.import_errors(import_job_id);

CREATE TABLE public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  actor_email TEXT,
  actor_role TEXT,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  summary TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_audit_logs_created ON public.audit_logs(created_at DESC);
CREATE INDEX idx_audit_logs_entity ON public.audit_logs(entity_type, entity_id);
CREATE INDEX idx_audit_logs_actor ON public.audit_logs(actor_id);

-- ----------------------------------------------------------------------------
-- 7. Updated_at & Automatic Event Eligibility Triggers
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_profiles_updated BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_events_updated BEFORE UPDATE ON public.events FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_locations_updated BEFORE UPDATE ON public.checkin_locations FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_uea_updated BEFORE UPDATE ON public.user_event_assignments FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_families_updated BEFORE UPDATE ON public.families FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_guardians_updated BEFORE UPDATE ON public.guardians FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_students_updated BEFORE UPDATE ON public.students FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_event_guardians_updated BEFORE UPDATE ON public.event_guardians FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_attendance_updated BEFORE UPDATE ON public.attendance FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Automatically enroll active guardians into newly created events
CREATE OR REPLACE FUNCTION public.auto_enroll_guardians_for_event()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
BEGIN
  INSERT INTO public.event_guardians (event_id, guardian_id, is_eligible)
  SELECT NEW.id, g.id, true
  FROM public.guardians g
  JOIN public.families f ON f.id = g.family_id
  WHERE g.is_active = true
    AND g.deleted_at IS NULL
    AND f.is_active = true
    AND f.deleted_at IS NULL
  ON CONFLICT (event_id, guardian_id) DO NOTHING;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_event_auto_enroll_guardians
  AFTER INSERT ON public.events
  FOR EACH ROW
  EXECUTE FUNCTION public.auto_enroll_guardians_for_event();

-- Automatically enroll newly added active guardian into all non-completed/non-cancelled events
CREATE OR REPLACE FUNCTION public.auto_enroll_guardian_into_events()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
BEGIN
  IF NEW.is_active = true AND NEW.deleted_at IS NULL THEN
    INSERT INTO public.event_guardians (event_id, guardian_id, is_eligible)
    SELECT e.id, NEW.id, true
    FROM public.events e
    WHERE e.status IN ('draft', 'scheduled', 'active')
    ON CONFLICT (event_id, guardian_id) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_guardian_auto_enroll_events
  AFTER INSERT ON public.guardians
  FOR EACH ROW
  EXECUTE FUNCTION public.auto_enroll_guardian_into_events();

-- ----------------------------------------------------------------------------
-- 8. Auth Helper Functions for RLS
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_my_role_code()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, extensions
AS $$
  SELECT r.code
  FROM public.profiles p
  JOIN public.roles r ON r.id = p.role_id
  WHERE p.id = auth.uid()
    AND p.is_active = true
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, extensions
AS $$
  SELECT COALESCE(public.get_my_role_code() = 'super_admin', false);
$$;

CREATE OR REPLACE FUNCTION public.has_event_access(p_event_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, extensions
AS $$
  SELECT
    public.is_super_admin()
    OR EXISTS (
      SELECT 1
      FROM public.user_event_assignments uea
      JOIN public.profiles p ON p.id = uea.user_id
      WHERE uea.user_id = auth.uid()
        AND uea.event_id = p_event_id
        AND uea.is_active = true
        AND p.is_active = true
    );
$$;

CREATE OR REPLACE FUNCTION public.write_audit_log(
  p_action TEXT,
  p_entity_type TEXT,
  p_entity_id TEXT,
  p_summary TEXT,
  p_metadata JSONB DEFAULT '{}'::jsonb
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_id UUID;
  v_email TEXT;
  v_role TEXT;
BEGIN
  SELECT p.email, r.code
  INTO v_email, v_role
  FROM public.profiles p
  JOIN public.roles r ON r.id = p.role_id
  WHERE p.id = auth.uid();

  INSERT INTO public.audit_logs (actor_id, actor_email, actor_role, action, entity_type, entity_id, summary, metadata)
  VALUES (auth.uid(), COALESCE(v_email, 'system'), COALESCE(v_role, 'system'), p_action, p_entity_type, p_entity_id, p_summary, COALESCE(p_metadata, '{}'::jsonb))
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$$;

-- ----------------------------------------------------------------------------
-- 9. Row Level Security (RLS)
-- ----------------------------------------------------------------------------
ALTER TABLE public.roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.checkin_locations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_event_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.families ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.guardians ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.students ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_guardians ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.family_qr_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_guardians ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.import_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.import_errors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- roles: authenticated can read
CREATE POLICY roles_select_auth ON public.roles
  FOR SELECT TO authenticated USING (true);

-- profiles: users can read own profile; super_admin can manage all; event_admin/operator can read active profiles for display
CREATE POLICY profiles_select ON public.profiles
  FOR SELECT TO authenticated
  USING (id = auth.uid() OR public.is_super_admin() OR public.get_my_role_code() IN ('event_admin', 'operator'));

CREATE POLICY profiles_insert_admin ON public.profiles
  FOR INSERT TO authenticated
  WITH CHECK (public.is_super_admin());

CREATE POLICY profiles_update_admin ON public.profiles
  FOR UPDATE TO authenticated
  USING (public.is_super_admin())
  WITH CHECK (public.is_super_admin());

-- events: super_admin sees all; assigned users see assigned events
CREATE POLICY events_select ON public.events
  FOR SELECT TO authenticated
  USING (public.has_event_access(id));

CREATE POLICY events_manage_admin ON public.events
  FOR ALL TO authenticated
  USING (public.is_super_admin())
  WITH CHECK (public.is_super_admin());

-- checkin_locations: authenticated staff can view locations for events they have access to or global locations
CREATE POLICY locations_select ON public.checkin_locations
  FOR SELECT TO authenticated
  USING (public.is_super_admin() OR event_id IS NULL OR public.has_event_access(event_id));

CREATE POLICY locations_manage_admin ON public.checkin_locations
  FOR ALL TO authenticated
  USING (public.is_super_admin())
  WITH CHECK (public.is_super_admin());

-- user_event_assignments: own assignments or super_admin
CREATE POLICY uea_select ON public.user_event_assignments
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_super_admin());

CREATE POLICY uea_manage_admin ON public.user_event_assignments
  FOR ALL TO authenticated
  USING (public.is_super_admin())
  WITH CHECK (public.is_super_admin());

-- master data (families, guardians, students, student_guardians):
-- active authenticated staff can read; super_admin and event_admin can manage (operator cannot mutate master data)
CREATE POLICY families_select ON public.families
  FOR SELECT TO authenticated
  USING (public.get_my_role_code() IS NOT NULL);

CREATE POLICY families_manage ON public.families
  FOR ALL TO authenticated
  USING (public.get_my_role_code() IN ('super_admin', 'event_admin'))
  WITH CHECK (public.get_my_role_code() IN ('super_admin', 'event_admin'));

CREATE POLICY guardians_select ON public.guardians
  FOR SELECT TO authenticated
  USING (public.get_my_role_code() IS NOT NULL);

CREATE POLICY guardians_manage ON public.guardians
  FOR ALL TO authenticated
  USING (public.get_my_role_code() IN ('super_admin', 'event_admin'))
  WITH CHECK (public.get_my_role_code() IN ('super_admin', 'event_admin'));

CREATE POLICY students_select ON public.students
  FOR SELECT TO authenticated
  USING (public.get_my_role_code() IS NOT NULL);

CREATE POLICY students_manage ON public.students
  FOR ALL TO authenticated
  USING (public.get_my_role_code() IN ('super_admin', 'event_admin'))
  WITH CHECK (public.get_my_role_code() IN ('super_admin', 'event_admin'));

CREATE POLICY sg_select ON public.student_guardians
  FOR SELECT TO authenticated
  USING (public.get_my_role_code() IS NOT NULL);

CREATE POLICY sg_manage ON public.student_guardians
  FOR ALL TO authenticated
  USING (public.get_my_role_code() IN ('super_admin', 'event_admin'))
  WITH CHECK (public.get_my_role_code() IN ('super_admin', 'event_admin'));

-- family_qr_codes: super_admin & event_admin can view for printing/management; super_admin manages via RPC
CREATE POLICY fqr_select ON public.family_qr_codes
  FOR SELECT TO authenticated
  USING (public.get_my_role_code() IN ('super_admin', 'event_admin'));

CREATE POLICY fqr_manage_admin ON public.family_qr_codes
  FOR ALL TO authenticated
  USING (public.is_super_admin())
  WITH CHECK (public.is_super_admin());

-- event_guardians: read if has event access; manage by super_admin or event_admin with access
CREATE POLICY eg_select ON public.event_guardians
  FOR SELECT TO authenticated
  USING (public.has_event_access(event_id));

CREATE POLICY eg_manage ON public.event_guardians
  FOR ALL TO authenticated
  USING (public.is_super_admin() OR (public.get_my_role_code() = 'event_admin' AND public.has_event_access(event_id)))
  WITH CHECK (public.is_super_admin() OR (public.get_my_role_code() = 'event_admin' AND public.has_event_access(event_id)));

-- attendance: read if has event access; direct INSERT/UPDATE blocked for operator (must go through atomic RPC)
CREATE POLICY attendance_select ON public.attendance
  FOR SELECT TO authenticated
  USING (public.has_event_access(event_id));

CREATE POLICY attendance_manage_admin ON public.attendance
  FOR UPDATE TO authenticated
  USING (public.is_super_admin() OR (public.get_my_role_code() = 'event_admin' AND public.has_event_access(event_id)))
  WITH CHECK (public.is_super_admin() OR (public.get_my_role_code() = 'event_admin' AND public.has_event_access(event_id)));

-- import_jobs & import_errors: super_admin only
CREATE POLICY import_jobs_admin ON public.import_jobs
  FOR ALL TO authenticated
  USING (public.is_super_admin())
  WITH CHECK (public.is_super_admin());

CREATE POLICY import_errors_admin ON public.import_errors
  FOR ALL TO authenticated
  USING (public.is_super_admin())
  WITH CHECK (public.is_super_admin());

-- audit_logs: super_admin can read all; inserts via SECURITY DEFINER RPC or super_admin
CREATE POLICY audit_logs_select_admin ON public.audit_logs
  FOR SELECT TO authenticated
  USING (public.is_super_admin());

CREATE POLICY audit_logs_insert_auth ON public.audit_logs
  FOR INSERT TO authenticated
  WITH CHECK (public.get_my_role_code() IS NOT NULL);

-- ----------------------------------------------------------------------------
-- 10. Atomic Business RPCs
-- ----------------------------------------------------------------------------

-- 10.1 Generate or regenerate 256-bit Family QR Token
CREATE OR REPLACE FUNCTION public.generate_family_qr_token(
  p_family_id UUID,
  p_reason TEXT DEFAULT 'Penerbitan QR keluarga'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_role TEXT;
  v_family RECORD;
  v_token TEXT;
  v_qr_id UUID;
BEGIN
  v_role := public.get_my_role_code();
  IF v_role NOT IN ('super_admin') THEN
    RAISE EXCEPTION 'Hanya Super Admin yang berwenang menerbitkan atau menerbitkan ulang QR keluarga';
  END IF;

  SELECT * INTO v_family FROM public.families WHERE id = p_family_id AND deleted_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Data keluarga tidak ditemukan';
  END IF;

  UPDATE public.family_qr_codes
  SET status = 'replaced',
      revoked_at = now(),
      revoked_by = auth.uid(),
      revoked_reason = COALESCE(p_reason, 'Diganti dengan QR baru')
  WHERE family_id = p_family_id
    AND status = 'active';

  -- 32 random bytes = 256-bit entropy -> 64 hex chars, zero PII
  v_token := encode(gen_random_bytes(32), 'hex');

  INSERT INTO public.family_qr_codes (family_id, token, status, issued_by)
  VALUES (p_family_id, v_token, 'active', auth.uid())
  RETURNING id INTO v_qr_id;

  PERFORM public.write_audit_log(
    'GENERATE_FAMILY_QR',
    'family_qr_codes',
    v_qr_id::text,
    'Menerbitkan QR keluarga untuk ' || v_family.head_name || ' (' || v_family.family_code || ')',
    jsonb_build_object('family_id', p_family_id, 'reason', p_reason)
  );

  RETURN jsonb_build_object(
    'id', v_qr_id,
    'family_id', p_family_id,
    'token', v_token,
    'status', 'active'
  );
END;
$$;

-- 10.2 Revoke Family QR Token
CREATE OR REPLACE FUNCTION public.revoke_family_qr_token(
  p_family_id UUID,
  p_reason TEXT DEFAULT 'Dinonaktifkan oleh admin'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_role TEXT;
  v_family RECORD;
  v_revoked_count INTEGER;
BEGIN
  v_role := public.get_my_role_code();
  IF v_role NOT IN ('super_admin') THEN
    RAISE EXCEPTION 'Hanya Super Admin yang berwenang menonaktifkan QR keluarga';
  END IF;

  SELECT * INTO v_family FROM public.families WHERE id = p_family_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Data keluarga tidak ditemukan';
  END IF;

  UPDATE public.family_qr_codes
  SET status = 'revoked',
      revoked_at = now(),
      revoked_by = auth.uid(),
      revoked_reason = COALESCE(NULLIF(trim(p_reason), ''), 'Dinonaktifkan oleh Super Admin')
  WHERE family_id = p_family_id
    AND status = 'active';

  GET DIAGNOSTICS v_revoked_count = ROW_COUNT;

  PERFORM public.write_audit_log(
    'REVOKE_FAMILY_QR',
    'families',
    p_family_id::text,
    'Menonaktifkan QR keluarga ' || v_family.head_name || ' (' || v_family.family_code || ')',
    jsonb_build_object('revoked_count', v_revoked_count, 'reason', p_reason)
  );

  RETURN jsonb_build_object('revoked', v_revoked_count > 0, 'revoked_count', v_revoked_count);
END;
$$;

-- 10.3 Verify Family QR Token for a specific Event (read-only lookup before check-in selection)
CREATE OR REPLACE FUNCTION public.verify_family_qr(
  p_token TEXT,
  p_event_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_role TEXT;
  v_qr RECORD;
  v_family RECORD;
  v_event RECORD;
  v_guardians JSONB;
  v_students JSONB;
  v_schedule_valid BOOLEAN;
  v_clean_token TEXT;
BEGIN
  v_role := public.get_my_role_code();
  IF v_role IS NULL THEN
    RETURN jsonb_build_object('valid', false, 'code', 'UNAUTHORIZED', 'message', 'Sesi pengguna tidak aktif atau tidak terautentikasi');
  END IF;

  IF NOT public.has_event_access(p_event_id) THEN
    RETURN jsonb_build_object('valid', false, 'code', 'EVENT_ACCESS_DENIED', 'message', 'Anda tidak memiliki penugasan untuk acara ini');
  END IF;

  SELECT * INTO v_event FROM public.events WHERE id = p_event_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('valid', false, 'code', 'EVENT_NOT_FOUND', 'message', 'Acara tidak ditemukan');
  END IF;

  v_clean_token := trim(COALESCE(p_token, ''));
  -- Support optional prefix format if QR payload is e.g. M2A:<token> or raw 64-char token
  IF v_clean_token LIKE 'M2A:%' THEN
    v_clean_token := substr(v_clean_token, 5);
  END IF;

  SELECT * INTO v_qr FROM public.family_qr_codes WHERE token = v_clean_token LIMIT 1;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('valid', false, 'code', 'QR_INVALID', 'message', 'QR Code tidak terdaftar di sistem');
  END IF;

  IF v_qr.status IN ('revoked', 'replaced') THEN
    RETURN jsonb_build_object(
      'valid', false,
      'code', 'QR_REVOKED',
      'message', CASE WHEN v_qr.status = 'replaced'
        THEN 'QR Code lama sudah diganti dengan QR terbaru'
        ELSE 'QR Code telah dinonaktifkan: ' || COALESCE(v_qr.revoked_reason, '-')
      END
    );
  END IF;

  SELECT * INTO v_family FROM public.families WHERE id = v_qr.family_id;
  IF NOT FOUND OR v_family.is_active = false OR v_family.deleted_at IS NOT NULL THEN
    RETURN jsonb_build_object('valid', false, 'code', 'FAMILY_INACTIVE', 'message', 'Data keluarga sedang nonaktif');
  END IF;

  v_schedule_valid := (v_event.status = 'active') AND (now() BETWEEN v_event.checkin_open_at AND v_event.checkin_close_at);

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', g.id,
      'full_name', g.full_name,
      'relation_to_family', g.relation_to_family,
      'phone', g.phone,
      'is_active', g.is_active,
      'is_eligible', COALESCE(eg.is_eligible, false),
      'exclusion_reason', eg.exclusion_reason,
      'already_checked_in', (a.id IS NOT NULL AND a.status <> 'cancelled'),
      'checked_in_at', a.checked_in_at,
      'location_name', cl.name,
      'checked_in_by_name', op.full_name
    ) ORDER BY
      CASE g.relation_to_family WHEN 'ayah' THEN 1 WHEN 'ibu' THEN 2 WHEN 'wali' THEN 3 ELSE 4 END,
      g.full_name
  ), '[]'::jsonb)
  INTO v_guardians
  FROM public.guardians g
  LEFT JOIN public.event_guardians eg ON eg.guardian_id = g.id AND eg.event_id = p_event_id
  LEFT JOIN public.attendance a ON a.guardian_id = g.id AND a.event_id = p_event_id
  LEFT JOIN public.checkin_locations cl ON cl.id = a.location_id
  LEFT JOIN public.profiles op ON op.id = a.checked_in_by
  WHERE g.family_id = v_family.id
    AND g.deleted_at IS NULL;

  SELECT COALESCE(jsonb_agg(DISTINCT jsonb_build_object(
    'id', s.id,
    'nis', s.nis,
    'full_name', s.full_name,
    'class_name', s.class_name,
    'dormitory', s.dormitory
  )), '[]'::jsonb)
  INTO v_students
  FROM public.students s
  JOIN public.student_guardians sg ON sg.student_id = s.id
  JOIN public.guardians g ON g.id = sg.guardian_id
  WHERE g.family_id = v_family.id
    AND s.deleted_at IS NULL
    AND g.deleted_at IS NULL;

  RETURN jsonb_build_object(
    'valid', true,
    'code', 'QR_VALID',
    'message', 'QR keluarga valid',
    'schedule_valid', v_schedule_valid,
    'can_override', (v_role = 'super_admin'),
    'event', jsonb_build_object(
      'id', v_event.id,
      'name', v_event.name,
      'code', v_event.code,
      'status', v_event.status,
      'checkin_open_at', v_event.checkin_open_at,
      'checkin_close_at', v_event.checkin_close_at
    ),
    'qr', jsonb_build_object(
      'id', v_qr.id,
      'status', v_qr.status,
      'issued_at', v_qr.issued_at
    ),
    'family', jsonb_build_object(
      'id', v_family.id,
      'family_code', v_family.family_code,
      'head_name', v_family.head_name,
      'region', v_family.region,
      'group_name', v_family.group_name,
      'phone', v_family.phone
    ),
    'guardians', v_guardians,
    'students', v_students
  );
END;
$$;

-- 10.4 Atomic Check-In Transaction RPC (concurrency-safe, per-guardian results)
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

  -- Check operator event & post assignment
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

  -- Validate event status & check-in time window
  IF NOT (p_override AND v_role = 'super_admin') THEN
    IF v_event.status <> 'active' THEN
      RETURN jsonb_build_object('ok', false, 'code', 'EVENT_NOT_ACTIVE', 'message', 'Acara belum dibuka untuk check-in (status: ' || v_event.status || ')');
    END IF;
    IF now() < v_event.checkin_open_at OR now() > v_event.checkin_close_at THEN
      RETURN jsonb_build_object('ok', false, 'code', 'OUTSIDE_SCHEDULE', 'message', 'Di luar jadwal check-in acara. Hubungi Super Admin untuk override.');
    END IF;
  END IF;

  -- Validate QR token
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

  -- Process each selected guardian in deterministic sorted UUID order to prevent deadlocks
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
    ON CONFLICT (event_id, guardian_id) DO NOTHING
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

-- 10.5 Merge Duplicate Families RPC (PRD 4.2)
CREATE OR REPLACE FUNCTION public.merge_duplicate_families(
  p_source_family_id UUID,
  p_target_family_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_role TEXT;
  v_moved_guardians INTEGER := 0;
BEGIN
  v_role := public.get_my_role_code();
  IF v_role NOT IN ('super_admin', 'event_admin') THEN
    RAISE EXCEPTION 'Tidak memiliki kewenangan menggabungkan data keluarga';
  END IF;
  IF p_source_family_id = p_target_family_id THEN
    RAISE EXCEPTION 'Keluarga sumber dan tujuan tidak boleh sama';
  END IF;

  UPDATE public.guardians
  SET family_id = p_target_family_id
  WHERE family_id = p_source_family_id;
  GET DIAGNOSTICS v_moved_guardians = ROW_COUNT;

  UPDATE public.attendance
  SET family_id = p_target_family_id
  WHERE family_id = p_source_family_id;

  UPDATE public.family_qr_codes
  SET status = 'revoked',
      revoked_at = now(),
      revoked_by = auth.uid(),
      revoked_reason = 'Digabungkan ke keluarga tujuan'
  WHERE family_id = p_source_family_id AND status = 'active';

  UPDATE public.families
  SET is_active = false,
      deleted_at = now(),
      notes = COALESCE(notes || E'\n', '') || 'Digabungkan ke family_id ' || p_target_family_id::text
  WHERE id = p_source_family_id;

  PERFORM public.write_audit_log(
    'MERGE_FAMILIES',
    'families',
    p_target_family_id::text,
    'Menggabungkan keluarga ' || p_source_family_id::text || ' ke ' || p_target_family_id::text,
    jsonb_build_object('source_family_id', p_source_family_id, 'target_family_id', p_target_family_id, 'moved_guardians', v_moved_guardians)
  );

  RETURN jsonb_build_object('ok', true, 'moved_guardians', v_moved_guardians);
END;
$$;

-- 10.6 Dashboard Statistics RPC (100% individual guardian based per PRD 4.8 & J)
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

  -- Per-location breakdown
  SELECT COALESCE(jsonb_agg(row_to_json(t)), '[]'::jsonb) INTO v_by_location
  FROM (
    SELECT
      COALESCE(cl.name, 'Tanpa Pos') AS location_name,
      COUNT(a.id) AS total_checkins
    FROM public.attendance a
    LEFT JOIN public.checkin_locations cl ON cl.id = a.location_id
    WHERE a.status <> 'cancelled'
      AND (p_event_id IS NULL OR a.event_id = p_event_id)
      AND (public.is_super_admin() OR public.has_event_access(a.event_id))
    GROUP BY cl.name
    ORDER BY total_checkins DESC
  ) t;

  -- Per-operator breakdown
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

  -- Hourly check-in trend in Asia/Jakarta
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

  -- Recent scan activity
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

  -- Per-event summary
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

-- ----------------------------------------------------------------------------
-- 11. Enable Supabase Realtime on attendance and events
-- ----------------------------------------------------------------------------
ALTER PUBLICATION supabase_realtime ADD TABLE public.attendance;
ALTER PUBLICATION supabase_realtime ADD TABLE public.events;
ALTER PUBLICATION supabase_realtime ADD TABLE public.family_qr_codes;

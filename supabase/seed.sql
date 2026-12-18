-- ============================================================================
-- Seed Data for Milad 2 Abad – Guardian Attendance Management System
-- Demo accounts (password: Milad2Abad#2026):
--   - superadmin@milad2abad.id (Super Admin)
--   - adminacara@milad2abad.id (Admin Acara)
--   - operator@milad2abad.id   (Operator Registrasi)
-- ============================================================================

DO $$
DECLARE
  v_super_role UUID;
  v_admin_role UUID;
  v_op_role UUID;
  v_super_id UUID := '11111111-1111-4111-8111-111111111101';
  v_admin_id UUID := '11111111-1111-4111-8111-111111111102';
  v_op_id UUID := '11111111-1111-4111-8111-111111111103';

  v_ev1 UUID := '22222222-2222-4222-8222-222222222201';
  v_ev2 UUID := '22222222-2222-4222-8222-222222222202';
  v_ev3 UUID := '22222222-2222-4222-8222-222222222203';

  v_loc1 UUID := '33333333-3333-4333-8333-333333333301';
  v_loc2 UUID := '33333333-3333-4333-8333-333333333302';
  v_loc3 UUID := '33333333-3333-4333-8333-333333333303';
  v_loc4 UUID := '33333333-3333-4333-8333-333333333304';

  v_fam1 UUID := '44444444-4444-4444-8444-444444444401';
  v_fam2 UUID := '44444444-4444-4444-8444-444444444402';
  v_fam3 UUID := '44444444-4444-4444-8444-444444444403';
  v_fam4 UUID := '44444444-4444-4444-8444-444444444404';
  v_fam5 UUID := '44444444-4444-4444-8444-444444444405';
  v_fam6 UUID := '44444444-4444-4444-8444-444444444406';

  v_g1 UUID := '55555555-5555-4555-8555-555555555501';
  v_g2 UUID := '55555555-5555-4555-8555-555555555502';
  v_g3 UUID := '55555555-5555-4555-8555-555555555503';
  v_g4 UUID := '55555555-5555-4555-8555-555555555504';
  v_g5 UUID := '55555555-5555-4555-8555-555555555505';
  v_g6 UUID := '55555555-5555-4555-8555-555555555506';
  v_g7 UUID := '55555555-5555-4555-8555-555555555507';
  v_g8 UUID := '55555555-5555-4555-8555-555555555508';
  v_g9 UUID := '55555555-5555-4555-8555-555555555509';
  v_g10 UUID := '55555555-5555-4555-8555-555555555510';

  v_s1 UUID := '66666666-6666-4666-8666-666666666601';
  v_s2 UUID := '66666666-6666-4666-8666-666666666602';
  v_s3 UUID := '66666666-6666-4666-8666-666666666603';
  v_s4 UUID := '66666666-6666-4666-8666-666666666604';
  v_s5 UUID := '66666666-6666-4666-8666-666666666605';
  v_s6 UUID := '66666666-6666-4666-8666-666666666606';
  v_s7 UUID := '66666666-6666-4666-8666-666666666607';

  v_qr1 UUID;
  v_qr2 UUID;
  v_pw_hash TEXT;
BEGIN
  SELECT id INTO v_super_role FROM public.roles WHERE code = 'super_admin';
  SELECT id INTO v_admin_role FROM public.roles WHERE code = 'event_admin';
  SELECT id INTO v_op_role FROM public.roles WHERE code = 'operator';

  v_pw_hash := crypt('Milad2Abad#2026', gen_salt('bf'));

  -- 1. Seed Auth Users & Profiles
  INSERT INTO auth.users (
    id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change, email_change_token_new,
    email_change_token_current, phone_change, phone_change_token, reauthentication_token
  ) VALUES
    (v_super_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'superadmin@milad2abad.id', v_pw_hash, now(), '{"provider":"email","providers":["email"]}', '{"full_name":"KH. Abdullah Hakim (Super Admin)"}', now(), now(), '', '', '', '', '', '', '', ''),
    (v_admin_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'adminacara@milad2abad.id', v_pw_hash, now(), '{"provider":"email","providers":["email"]}', '{"full_name":"Ust. Muhammad Ridwan (Admin Acara)"}', now(), now(), '', '', '', '', '', '', '', ''),
    (v_op_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'operator@milad2abad.id', v_pw_hash, now(), '{"provider":"email","providers":["email"]}', '{"full_name":"Ahmad Zaki (Operator Pos 1)"}', now(), now(), '', '', '', '', '', '', '', '')
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO auth.identities (id, user_id, identity_data, provider, provider_id, last_sign_in_at, created_at, updated_at)
  VALUES
    (gen_random_uuid(), v_super_id, jsonb_build_object('sub', v_super_id::text, 'email', 'superadmin@milad2abad.id'), 'email', v_super_id::text, now(), now(), now()),
    (gen_random_uuid(), v_admin_id, jsonb_build_object('sub', v_admin_id::text, 'email', 'adminacara@milad2abad.id'), 'email', v_admin_id::text, now(), now(), now()),
    (gen_random_uuid(), v_op_id, jsonb_build_object('sub', v_op_id::text, 'email', 'operator@milad2abad.id'), 'email', v_op_id::text, now(), now(), now())
  ON CONFLICT DO NOTHING;

  INSERT INTO public.profiles (id, role_id, full_name, email, phone, is_active) VALUES
    (v_super_id, v_super_role, 'KH. Abdullah Hakim', 'superadmin@milad2abad.id', '081110002001', true),
    (v_admin_id, v_admin_role, 'Ust. Muhammad Ridwan', 'adminacara@milad2abad.id', '081110002002', true),
    (v_op_id, v_op_role, 'Ahmad Zaki', 'operator@milad2abad.id', '081110002003', true)
  ON CONFLICT (id) DO NOTHING;

  -- 2. Seed Families, Guardians, Students, Relations (including PRD Example: Keluarga Ahmad Fauzi)
  INSERT INTO public.families (id, family_code, head_name, region, group_name, address, phone) VALUES
    (v_fam1, 'KEL-0001', 'Keluarga Ahmad Fauzi', 'Jawa Timur', 'Kafilah Surabaya', 'Jl. Sunan Ampel No. 12, Surabaya', '081234567801'),
    (v_fam2, 'KEL-0002', 'Keluarga H. Rahmat Hidayat', 'Jawa Tengah', 'Kafilah Semarang', 'Jl. Pandanaran No. 45, Semarang', '081234567802'),
    (v_fam3, 'KEL-0003', 'Keluarga KH. Mansur Ali', 'Jawa Barat', 'Kafilah Bandung', 'Jl. Cihampelas No. 88, Bandung', '081234567803'),
    (v_fam4, 'KEL-0004', 'Keluarga Drs. Hendra Wijaya', 'DKI Jakarta', 'Kafilah Jakarta', 'Jl. Tebet Barat No. 5, Jakarta Selatan', '081234567804'),
    (v_fam5, 'KEL-0005', 'Keluarga Hj. Nurul Hidayah', 'DI Yogyakarta', 'Kafilah Yogyakarta', 'Jl. Kaliurang KM 7, Sleman', '081234567805'),
    (v_fam6, 'KEL-0006', 'Keluarga H. Syamsul Arifin', 'Jawa Timur', 'Kafilah Malang', 'Jl. Ijen No. 19, Malang', '081234567806')
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.guardians (id, family_id, identity_number, full_name, relation_to_family, gender, phone) VALUES
    (v_g1, v_fam1, '3578010101750001', 'Ahmad Fauzi', 'ayah', 'L', '081234567801'),
    (v_g2, v_fam1, '3578010202780002', 'Siti Aminah', 'ibu', 'P', '081234567811'),
    (v_g3, v_fam2, '3374010303720003', 'H. Rahmat Hidayat', 'ayah', 'L', '081234567802'),
    (v_g4, v_fam2, '3374010404760004', 'Hj. Fatimah Azzahra', 'ibu', 'P', '081234567812'),
    (v_g5, v_fam3, '3273010505690005', 'KH. Mansur Ali', 'ayah', 'L', '081234567803'),
    (v_g6, v_fam4, '3174010606740006', 'Drs. Hendra Wijaya', 'ayah', 'L', '081234567804'),
    (v_g7, v_fam4, '3174010707770007', 'Dewi Sartika', 'ibu', 'P', '081234567814'),
    (v_g8, v_fam5, '3404010808750008', 'Hj. Nurul Hidayah', 'ibu', 'P', '081234567805'),
    (v_g9, v_fam6, '3573010909710009', 'H. Syamsul Arifin', 'ayah', 'L', '081234567806'),
    (v_g10, v_fam6, '3573011010730010', 'Ustadz Arif Rahman (Paman)', 'wali', 'L', '081234567816')
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.students (id, nis, full_name, class_name, dormitory, region, group_name, gender) VALUES
    (v_s1, '2026001', 'Muhammad Fulan', 'XII IPA 1', 'Asrama Al-Ghazali', 'Jawa Timur', 'Kafilah Surabaya', 'L'),
    (v_s2, '2026002', 'Muhammad Fulanah', 'X Agama 2', 'Asrama Khadijah', 'Jawa Timur', 'Kafilah Surabaya', 'P'),
    (v_s3, '2026003', 'Zaidan Al-Farisi', 'XI IPS 1', 'Asrama Ibnu Sina', 'Jawa Tengah', 'Kafilah Semarang', 'L'),
    (v_s4, '2026004', 'Aisyah Humaira', 'XII Bahasa', 'Asrama Aisyah', 'Jawa Barat', 'Kafilah Bandung', 'P'),
    (v_s5, '2026005', 'Rayyan Pratama', 'X IPA 1', 'Asrama Al-Farabi', 'DKI Jakarta', 'Kafilah Jakarta', 'L'),
    (v_s6, '2026006', 'Nadia Salsabila', 'XI Agama 1', 'Asrama Khadijah', 'DI Yogyakarta', 'Kafilah Yogyakarta', 'P'),
    (v_s7, '2026007', 'Luqman Hakim', 'XII Agama 1', 'Asrama Al-Ghazali', 'Jawa Timur', 'Kafilah Malang', 'L')
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.student_guardians (student_id, guardian_id, relationship_label, is_primary) VALUES
    (v_s1, v_g1, 'Ayah', true),
    (v_s1, v_g2, 'Ibu', false),
    (v_s2, v_g1, 'Ayah', true),
    (v_s2, v_g2, 'Ibu', false),
    (v_s3, v_g3, 'Ayah', true),
    (v_s3, v_g4, 'Ibu', false),
    (v_s4, v_g5, 'Ayah', true),
    (v_s5, v_g6, 'Ayah', true),
    (v_s5, v_g7, 'Ibu', false),
    (v_s6, v_g8, 'Ibu', true),
    (v_s7, v_g9, 'Ayah', true),
    (v_s7, v_g10, 'Wali', false)
  ON CONFLICT (student_id, guardian_id) DO NOTHING;

  -- 3. Generate permanent 256-bit Family QR Codes (fixed deterministic 64-hex for demo testing + random for others)
  INSERT INTO public.family_qr_codes (family_id, token, status, issued_by) VALUES
    (v_fam1, 'a1b2c3d4e5f60718293a4b5c6d7e8f90112233445566778899aabbccddeeff01', 'active', v_super_id),
    (v_fam2, 'b2c3d4e5f60718293a4b5c6d7e8f90112233445566778899aabbccddeeff0202', 'active', v_super_id),
    (v_fam3, encode(gen_random_bytes(32), 'hex'), 'active', v_super_id),
    (v_fam4, encode(gen_random_bytes(32), 'hex'), 'active', v_super_id),
    (v_fam5, encode(gen_random_bytes(32), 'hex'), 'active', v_super_id),
    (v_fam6, encode(gen_random_bytes(32), 'hex'), 'active', v_super_id)
  ON CONFLICT DO NOTHING;

  -- 4. Seed Events (triggers auto-enroll all active guardians!)
  INSERT INTO public.events (id, code, name, description, start_date, end_date, checkin_open_at, checkin_close_at, location, status, created_by) VALUES
    (v_ev1, 'M2A-OPENING', 'Pembukaan Akbar Milad 2 Abad', 'Sidang terbuka, istighotsah kubro, dan sambutan Pimpinan Pondok Pesantren', CURRENT_DATE, CURRENT_DATE + 1, now() - interval '6 hours', now() + interval '48 hours', 'Lapangan Utama & Masjid Agung', 'active', v_super_id),
    (v_ev2, 'M2A-HAUL', 'Haul Masyayikh & Doa Bersama', 'Pengajian akbar dan doa bersama para wali santri dan alumni', CURRENT_DATE + 1, CURRENT_DATE + 1, now() - interval '2 hours', now() + interval '72 hours', 'Aula Utama Al-Munawwir', 'active', v_super_id),
    (v_ev3, 'M2A-PLENO', 'Silaturahmi & Pleno Wali Santri', 'Musyawarah program pendidikan tahun ajaran baru', CURRENT_DATE + 3, CURRENT_DATE + 3, now() + interval '2 days', now() + interval '4 days', 'Gedung Serbaguna Timur', 'scheduled', v_super_id)
  ON CONFLICT (id) DO NOTHING;

  -- 5. Seed Check-in Locations
  INSERT INTO public.checkin_locations (id, event_id, code, name, description, is_active) VALUES
    (v_loc1, v_ev1, 'POS-UTAMA', 'Pos Gerbang Utama', 'Pintu masuk utara tamu dan wali santri', true),
    (v_loc2, v_ev1, 'POS-AULA', 'Pos Aula Timur', 'Registrasi sektor timur dan kafilah luar kota', true),
    (v_loc3, v_ev2, 'POS-MASJID', 'Pos Masjid Agung', 'Meja registrasi serambi masjid', true),
    (v_loc4, NULL, 'POS-VIP', 'Pos VIP Gedung Selatan', 'Registrasi tamu undangan dan sesepuh', true)
  ON CONFLICT (id) DO NOTHING;

  -- 6. Seed User Assignments
  INSERT INTO public.user_event_assignments (user_id, event_id, location_id, is_active, assigned_by) VALUES
    (v_admin_id, v_ev1, NULL, true, v_super_id),
    (v_admin_id, v_ev2, NULL, true, v_super_id),
    (v_op_id, v_ev1, v_loc1, true, v_super_id),
    (v_op_id, v_ev1, v_loc2, true, v_super_id),
    (v_op_id, v_ev2, v_loc3, true, v_super_id)
  ON CONFLICT DO NOTHING;

  -- 7. Seed realistic initial attendance (only Ahmad Fauzi from KEL-0001 checked in, Siti Aminah NOT yet checked in to demonstrate PRD Section 1!)
  SELECT id INTO v_qr1 FROM public.family_qr_codes WHERE family_id = v_fam1 AND status = 'active' LIMIT 1;
  SELECT id INTO v_qr2 FROM public.family_qr_codes WHERE family_id = v_fam2 AND status = 'active' LIMIT 1;

  INSERT INTO public.attendance (event_id, guardian_id, family_id, qr_code_id, location_id, checked_in_by, checked_in_at, method, status) VALUES
    (v_ev1, v_g1, v_fam1, v_qr1, v_loc1, v_op_id, now() - interval '35 minutes', 'camera', 'present'),
    (v_ev1, v_g3, v_fam2, v_qr2, v_loc2, v_op_id, now() - interval '18 minutes', 'usb_scanner', 'present'),
    (v_ev1, v_g4, v_fam2, v_qr2, v_loc2, v_op_id, now() - interval '18 minutes', 'usb_scanner', 'present')
  ON CONFLICT (event_id, guardian_id) DO NOTHING;

  PERFORM public.write_audit_log('SEED_SYSTEM', 'system', NULL, 'Inisialisasi data awal Milad 2 Abad selesai', '{}'::jsonb);
END $$;

import { optionsResponse, errorResponse, jsonResponse } from '../_shared/cors.ts';
import { createAdminClient, requireAuthenticatedUser } from '../_shared/supabase.ts';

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
      return errorResponse('Hanya Super Admin yang berwenang mengelola akun pengguna', 403, 'FORBIDDEN', req);
    }

    const admin = createAdminClient();
    const body = await req.json();
    const { action } = body;

    if (action === 'create') {
      const { email, password, full_name, phone, role_code } = body;
      if (!email || !password || !full_name || !role_code) {
        return errorResponse('Email, password, nama lengkap, dan role wajib diisi', 400, 'MISSING_PARAMS', req);
      }
      if (String(password).length < 8) {
        return errorResponse('Password minimal 8 karakter', 400, 'WEAK_PASSWORD', req);
      }

      const { data: roleRow, error: roleErr } = await admin
        .from('roles')
        .select('id, code')
        .eq('code', role_code)
        .single();
      if (roleErr || !roleRow) return errorResponse('Role tidak valid', 400, 'INVALID_ROLE', req);

      const { data: created, error: createErr } = await admin.auth.admin.createUser({
        email: String(email).trim().toLowerCase(),
        password: String(password),
        email_confirm: true,
        user_metadata: { full_name: String(full_name).trim() },
      });

      if (createErr || !created.user) {
        return errorResponse(createErr?.message || 'Gagal membuat akun auth', 400, 'AUTH_CREATE_FAILED', req);
      }

      const { data: profile, error: profErr } = await admin
        .from('profiles')
        .insert({
          id: created.user.id,
          role_id: roleRow.id,
          full_name: String(full_name).trim(),
          email: String(email).trim().toLowerCase(),
          phone: phone ? String(phone).trim() : null,
          is_active: true,
        })
        .select('*, roles(id, code, name)')
        .single();

      if (profErr) {
        await admin.auth.admin.deleteUser(created.user.id);
        return errorResponse(profErr.message, 400, 'PROFILE_CREATE_FAILED', req);
      }

      await auth.userClient.rpc('write_audit_log', {
        p_action: 'CREATE_USER',
        p_entity_type: 'profiles',
        p_entity_id: profile.id,
        p_summary: `Membuat akun ${profile.full_name} (${roleRow.code})`,
        p_metadata: { email: profile.email, role: roleRow.code },
      });

      return jsonResponse({ ok: true, profile }, 200, req);
    }

    if (action === 'update') {
      const { user_id, full_name, phone, role_code, is_active, new_password } = body;
      if (!user_id) return errorResponse('Parameter user_id wajib diisi', 400, 'MISSING_PARAMS', req);

      if (user_id === auth.user.id) {
        if (is_active === false) {
          return errorResponse('Tidak dapat menonaktifkan akun Anda sendiri', 400, 'SELF_DEACTIVATE_FORBIDDEN', req);
        }
        if (role_code && role_code !== 'super_admin') {
          return errorResponse('Tidak dapat menurunkan role akun Anda sendiri', 400, 'SELF_DEMOTE_FORBIDDEN', req);
        }
      }

      const patch: Record<string, unknown> = {};
      if (full_name !== undefined) patch.full_name = String(full_name).trim();
      if (phone !== undefined) patch.phone = phone ? String(phone).trim() : null;
      if (is_active !== undefined) patch.is_active = Boolean(is_active);
      if (role_code) {
        const { data: roleRow } = await admin.from('roles').select('id').eq('code', role_code).single();
        if (!roleRow) return errorResponse('Role tidak valid', 400, 'INVALID_ROLE', req);
        patch.role_id = roleRow.id;
      }

      if (new_password !== undefined && String(new_password).length > 0) {
        if (String(new_password).length < 8) {
          return errorResponse('Password baru minimal 8 karakter', 400, 'WEAK_PASSWORD', req);
        }
        const { error: pwErr } = await admin.auth.admin.updateUserById(user_id, {
          password: String(new_password),
        });
        if (pwErr) return errorResponse(pwErr.message, 400, 'PASSWORD_UPDATE_FAILED', req);
      }

      const { data: profile, error: updErr } = await admin
        .from('profiles')
        .update(patch)
        .eq('id', user_id)
        .select('*, roles(id, code, name)')
        .single();

      if (updErr) return errorResponse(updErr.message, 400, 'PROFILE_UPDATE_FAILED', req);

      await auth.userClient.rpc('write_audit_log', {
        p_action: 'UPDATE_USER',
        p_entity_type: 'profiles',
        p_entity_id: user_id,
        p_summary: `Memperbarui akun ${profile.full_name}`,
        p_metadata: patch,
      });

      return jsonResponse({ ok: true, profile }, 200, req);
    }

    return errorResponse('Action tidak dikenal', 400, 'INVALID_ACTION', req);
  } catch (err) {
    return errorResponse((err as Error).message || 'Gagal mengelola user', 500, 'INTERNAL_ERROR', req);
  }
});

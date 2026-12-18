import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

export function createUserClient(req: Request) {
  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
  const authHeader = req.headers.get('Authorization') ?? '';

  return createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false },
  });
}

export function createAdminClient() {
  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

  return createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false },
  });
}

export async function requireAuthenticatedUser(req: Request) {
  const userClient = createUserClient(req);
  const { data: { user }, error } = await userClient.auth.getUser();
  if (error || !user) {
    return { error: 'Sesi tidak valid atau belum login', status: 401 as const };
  }

  const { data: profile, error: profErr } = await userClient
    .from('profiles')
    .select('id, full_name, email, is_active, roles(code, name)')
    .eq('id', user.id)
    .single();

  if (profErr || !profile || !profile.is_active) {
    return { error: 'Profil pengguna tidak aktif', status: 403 as const };
  }

  const roleCode = (profile as { roles?: { code?: string } })?.roles?.code ?? '';
  return { userClient, user, profile, roleCode };
}

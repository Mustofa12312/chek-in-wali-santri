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

export async function fetchAllPages<T = any>(
  buildQuery: () => any,
  pageSize = 1000,
  maxPages = 20
): Promise<T[]> {
  const all: T[] = [];
  for (let page = 0; page < maxPages; page++) {
    const from = page * pageSize;
    const to = from + pageSize - 1;
    const { data, error } = await buildQuery().range(from, to);
    if (error) throw new Error(error.message);
    const chunk = (data ?? []) as T[];
    all.push(...chunk);
    if (chunk.length < pageSize) break;
  }
  return all;
}

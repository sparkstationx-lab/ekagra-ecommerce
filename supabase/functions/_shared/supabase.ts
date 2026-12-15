import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export interface VerifiedEdgeUser {
  id: string;
  email: string;
  fullName: string;
  role: 'customer' | 'manager' | 'admin';
}

export function getSupabaseServiceClient(): SupabaseClient {
  const url = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !serviceRoleKey) {
    throw new Error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in Edge Function secrets.');
  }
  return createClient(url, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

export function extractBearerToken(req: Request): string | null {
  const auth = req.headers.get('authorization') || '';
  if (!auth.toLowerCase().startsWith('bearer ')) return null;
  const token = auth.slice(7).trim();
  return token || null;
}

export async function getOptionalAuthUser(
  req: Request,
  supa: SupabaseClient,
): Promise<VerifiedEdgeUser | null> {
  const token = extractBearerToken(req);
  if (!token) return null;

  const { data, error } = await supa.auth.getUser(token);
  if (error || !data?.user || !data.user.email) return null;

  const { data: profile } = await supa
    .from('profiles')
    .select('role, full_name')
    .eq('id', data.user.id)
    .maybeSingle();

  const role =
    profile?.role === 'admin' || profile?.role === 'manager' ? profile.role : 'customer';

  return {
    id: data.user.id,
    email: data.user.email.toLowerCase(),
    fullName:
      profile?.full_name ||
      String(data.user.user_metadata?.full_name || data.user.user_metadata?.name || ''),
    role,
  };
}

export async function requireAdminUser(
  req: Request,
  supa: SupabaseClient,
): Promise<VerifiedEdgeUser> {
  const user = await getOptionalAuthUser(req, supa);
  if (!user) {
    throw Object.assign(new Error('Authentication required.'), { status: 401 });
  }
  if (user.role !== 'admin' && user.role !== 'manager') {
    throw Object.assign(new Error('Administrator or Store Manager privileges required.'), {
      status: 403,
    });
  }
  return user;
}

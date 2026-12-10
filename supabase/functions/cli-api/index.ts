// EnvNook CLI API.
//
// The CLI authenticates with a Clerk OAuth access token (PKCE, loopback
// callback). This function verifies that token against Clerk's JWKS, then reads
// and writes the database with the service role. Every query is scoped to the
// verified `sub`; the service role bypasses RLS, so ownership is checked here
// and again inside save_environment_snapshot().
//
// Deploy: supabase functions deploy cli-api
// Secrets: supabase secrets set SUPABASE_SERVICE_ROLE_KEY=... ENVNOOK_CLERK_ISSUER=...
//
// No plaintext secret value is accepted by this function. It only stores
// ciphertext produced on the user's machine.

import { createClient } from 'npm:@supabase/supabase-js@2';
import { createRemoteJWKSet, jwtVerify } from 'npm:jose@5';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, content-type, apikey, x-client-info',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SERVICE_ROLE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const ISSUER = Deno.env.get('ENVNOOK_CLERK_ISSUER') ?? '';
const AUDIENCE = Deno.env.get('ENVNOOK_CLERK_OAUTH_CLIENT_ID') ?? '';

let jwks: ReturnType<typeof createRemoteJWKSet> | null = null;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

function fail(message: string, status = 400, code?: string): Response {
  return json({ error: message, code }, status);
}

async function verifiedUserId(req: Request): Promise<string | null> {
  const header = req.headers.get('authorization') ?? '';
  if (!header.toLowerCase().startsWith('bearer ')) return null;
  const token = header.slice(7).trim();
  if (!token || !ISSUER) return null;
  if (!jwks) jwks = createRemoteJWKSet(new URL(`${ISSUER}/.well-known/jwks.json`));

  try {
    const { payload } = await jwtVerify(token, jwks, {
      issuer: ISSUER,
      ...(AUDIENCE ? { audience: AUDIENCE } : {}),
      clockTolerance: 5,
    });
    const sub = typeof payload.sub === 'string' ? payload.sub : '';
    return sub.startsWith('user_') || sub.startsWith('org_') ? sub : null;
  } catch {
    return null;
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });

  if (!SUPABASE_URL || !SERVICE_ROLE || !ISSUER) {
    return fail('Server is not configured.', 503, 'not_configured');
  }

  const userId = await verifiedUserId(req);
  if (!userId) return fail('Your session is not valid. Run: envnook login', 401, 'unauthenticated');

  const db = createClient(SUPABASE_URL, SERVICE_ROLE, { auth: { persistSession: false } });
  const url = new URL(req.url);
  const action = url.searchParams.get('action') ?? '';

  try {
    switch (action) {
      case 'me': {
        const { data, error } = await db
          .from('profiles')
          .select('user_id, display_name, email, kdf_salt, kdf_params, wrapped_vault_key, wrap_iv, enc_version')
          .eq('user_id', userId)
          .maybeSingle();
        if (error) return fail('Could not read profile.', 500, 'db_error');
        return json({ user_id: userId, profile: data ?? null });
      }

      case 'projects': {
        const { data, error } = await db
          .from('projects')
          .select('id, name, description, created_at, updated_at')
          .eq('user_id', userId)
          .is('deleted_at', null)
          .order('created_at', { ascending: true });
        if (error) return fail('Could not read projects.', 500, 'db_error');
        return json({ projects: data ?? [] });
      }

      case 'environments': {
        const projectId = url.searchParams.get('project_id');
        if (!projectId) return fail('project_id is required.', 400, 'invalid_request');
        const { data: project } = await db
          .from('projects')
          .select('id, name')
          .eq('id', projectId)
          .eq('user_id', userId)
          .is('deleted_at', null)
          .maybeSingle();
        if (!project) return fail('Project not found.', 404, 'not_found');

        const { data, error } = await db
          .from('environments')
          .select('id, project_id, name, kind, key_version, created_at')
          .eq('project_id', projectId)
          .eq('user_id', userId)
          .is('deleted_at', null)
          .order('created_at', { ascending: true });
        if (error) return fail('Could not read environments.', 500, 'db_error');
        return json({ project, environments: data ?? [] });
      }

      case 'pull': {
        const environmentId = url.searchParams.get('environment_id');
        if (!environmentId) return fail('environment_id is required.', 400, 'invalid_request');

        const { data: env } = await db
          .from('environments')
          .select('id, name, kind, project_id, user_id, wrapped_dek, dek_iv, key_version')
          .eq('id', environmentId)
          .eq('user_id', userId)
          .is('deleted_at', null)
          .maybeSingle();
        if (!env) return fail('Environment not found.', 404, 'not_found');

        const { data: project } = await db
          .from('projects')
          .select('id, name')
          .eq('id', env.project_id)
          .eq('user_id', userId)
          .maybeSingle();
        if (!project) return fail('Project not found.', 404, 'not_found');

        const { data: profile } = await db
          .from('profiles')
          .select('kdf_salt, kdf_params, wrapped_vault_key, wrap_iv')
          .eq('user_id', userId)
          .maybeSingle();
        if (!profile?.wrapped_vault_key || !profile.kdf_salt || !profile.wrap_iv) {
          return fail('Your vault is not set up. Open the EnvNook dashboard first.', 409, 'vault_missing');
        }

        const { data: version } = await db
          .from('environment_versions')
          .select('version, ciphertext, iv, enc_version, key_version')
          .eq('environment_id', env.id)
          .eq('user_id', userId)
          .order('version', { ascending: false })
          .limit(1)
          .maybeSingle();

        const { data: vars } = await db
          .from('encrypted_variables')
          .select('variable_name, ciphertext, iv, enc_version, value_version')
          .eq('environment_id', env.id)
          .eq('user_id', userId)
          .order('variable_name', { ascending: true });

        return json({
          user_id: userId,
          environment: {
            id: env.id,
            name: env.name,
            kind: env.kind,
            project_id: project.id,
            project_name: project.name,
          },
          vault: { ct: profile.wrapped_vault_key, iv: profile.wrap_iv },
          dek: { ct: env.wrapped_dek, iv: env.dek_iv },
          key_version: env.key_version,
          version: version?.version ?? 0,
          ciphertext: version?.ciphertext ?? '',
          iv: version?.iv ?? '',
          enc_version: version?.enc_version ?? 1,
          variables: (vars ?? []).map((v) => ({
            name: v.variable_name,
            ciphertext: v.ciphertext,
            iv: v.iv,
            enc_version: v.enc_version,
            value_version: v.value_version,
          })),
          profile: {
            kdf_salt: profile.kdf_salt,
            kdf_params: profile.kdf_params,
            wrapped_vault_key: profile.wrapped_vault_key,
            wrap_iv: profile.wrap_iv,
          },
        });
      }

      case 'push': {
        if (req.method !== 'POST') return fail('Use POST.', 405, 'method_not_allowed');
        const body = await req.json().catch(() => null);
        if (!body) return fail('Invalid JSON body.', 400, 'invalid_request');

        const {
          environment_id,
          ciphertext,
          iv,
          enc_version,
          variables,
          dek_wrapped,
          dek_iv,
          note,
        } = body as Record<string, unknown>;

        if (typeof environment_id !== 'string' || typeof ciphertext !== 'string' || typeof iv !== 'string') {
          return fail('environment_id, ciphertext and iv are required.', 400, 'invalid_request');
        }
        if (!Array.isArray(variables) || variables.length === 0) {
          return fail('variables must be a non-empty array.', 400, 'invalid_request');
        }
        if (variables.length > 500) return fail('Too many variables (max 500).', 400, 'too_many');

        for (const item of variables) {
          const v = item as Record<string, unknown>;
          if (typeof v?.name !== 'string' || typeof v?.ciphertext !== 'string' || typeof v?.iv !== 'string') {
            return fail('Each variable needs name, ciphertext and iv.', 400, 'invalid_request');
          }
          if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(v.name)) {
            return fail('Invalid variable name.', 400, 'invalid_request');
          }
        }

        const { data, error } = await db.rpc('save_environment_snapshot', {
          p_user_id: userId,
          p_environment_id: environment_id,
          p_dek_wrapped: typeof dek_wrapped === 'string' ? dek_wrapped : null,
          p_dek_iv: typeof dek_iv === 'string' ? dek_iv : null,
          p_ciphertext: ciphertext,
          p_iv: iv,
          p_enc_version: typeof enc_version === 'number' ? enc_version : 1,
          p_variables: variables,
          p_note: typeof note === 'string' ? note : null,
        });

        if (error) {
          const notFound = error.code === 'P0002';
          return fail(notFound ? 'Environment not found.' : 'Could not save the snapshot.', notFound ? 404 : 400, error.code);
        }

        const row = Array.isArray(data) ? data[0] : data;
        return json({
          environment_id,
          version: row?.version ?? 0,
          variable_count: row?.variable_count ?? variables.length,
        });
      }

      case 'export': {
        const { data: projects } = await db
          .from('projects')
          .select('id, name, description, created_at, updated_at')
          .eq('user_id', userId)
          .is('deleted_at', null);

        const { data: environments } = await db
          .from('environments')
          .select('id, project_id, name, kind, wrapped_dek, dek_iv, key_version, created_at')
          .eq('user_id', userId)
          .is('deleted_at', null);

        const { data: variables } = await db
          .from('encrypted_variables')
          .select('environment_id, variable_name, ciphertext, iv, enc_version, value_version')
          .eq('user_id', userId);

        const { data: versions } = await db
          .from('environment_versions')
          .select('environment_id, version, ciphertext, iv, enc_version, key_version, variable_count, note, created_at')
          .eq('user_id', userId);

        const { data: profile } = await db
          .from('profiles')
          .select('kdf_salt, kdf_params, wrapped_vault_key, wrap_iv, recovery_wrapped_vault_key, recovery_iv, recovery_salt, enc_version')
          .eq('user_id', userId)
          .maybeSingle();

        return json({
          user_id: userId,
          exported_at: new Date().toISOString(),
          profile: profile ?? null,
          projects: projects ?? [],
          environments: environments ?? [],
          encrypted_variables: variables ?? [],
          environment_versions: versions ?? [],
        });
      }

      case 'health':
        return json({ ok: true });

      default:
        return fail('Unknown action.', 404, 'unknown_action');
    }
  } catch (error) {
    console.error('cli-api failure', error instanceof Error ? error.message : 'unknown');
    return fail('Unexpected server error.', 500, 'server_error');
  }
});

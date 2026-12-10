import type { SupabaseClient } from '@supabase/supabase-js';
import type { EnvironmentKind, Profile } from '../../shared/types';

export interface ProjectRow {
  id: string;
  name: string;
  description: string | null;
  created_at: string;
  updated_at: string;
}

export interface EnvironmentRow {
  id: string;
  project_id: string;
  name: string;
  kind: EnvironmentKind;
  key_version: number;
  wrapped_dek: string | null;
  created_at: string;
  updated_at: string;
}

export async function bootstrapProfile(client: SupabaseClient, displayName: string): Promise<void> {
  const { error } = await client.rpc('bootstrap_profile', { p_display_name: displayName });
  if (error) throw error;
}

export async function getProfile(client: SupabaseClient, userId: string): Promise<Profile | null> {
  const { data, error } = await client
    .from('profiles')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw error;
  return (data as Profile | null) ?? null;
}

export async function listProjects(client: SupabaseClient): Promise<ProjectRow[]> {
  const { data, error } = await client
    .from('projects')
    .select('id, name, description, created_at, updated_at')
    .is('deleted_at', null)
    .order('created_at', { ascending: true });
  if (error) throw error;
  return (data as ProjectRow[]) ?? [];
}

export async function createProject(
  client: SupabaseClient,
  userId: string,
  name: string,
  description: string | null,
): Promise<ProjectRow> {
  const { data, error } = await client
    .from('projects')
    .insert({ user_id: userId, name: name.trim(), description })
    .select('id, name, description, created_at, updated_at')
    .single();
  if (error) throw error;
  return data as ProjectRow;
}

export async function renameProject(client: SupabaseClient, id: string, name: string): Promise<void> {
  const { error } = await client.from('projects').update({ name: name.trim() }).eq('id', id);
  if (error) throw error;
}

export async function deleteProject(client: SupabaseClient, id: string): Promise<void> {
  const { error } = await client
    .from('projects')
    .update({ deleted_at: new Date().toISOString() })
    .eq('id', id);
  if (error) throw error;
}

export async function getProject(client: SupabaseClient, id: string): Promise<ProjectRow | null> {
  const { data, error } = await client
    .from('projects')
    .select('id, name, description, created_at, updated_at')
    .eq('id', id)
    .is('deleted_at', null)
    .maybeSingle();
  if (error) throw error;
  return (data as ProjectRow | null) ?? null;
}

export async function listEnvironments(client: SupabaseClient, projectId: string): Promise<EnvironmentRow[]> {
  const { data, error } = await client
    .from('environments')
    .select('id, project_id, name, kind, key_version, wrapped_dek, created_at, updated_at')
    .eq('project_id', projectId)
    .is('deleted_at', null)
    .order('created_at', { ascending: true });
  if (error) throw error;
  return (data as EnvironmentRow[]) ?? [];
}

export async function listAllEnvironments(client: SupabaseClient): Promise<EnvironmentRow[]> {
  const { data, error } = await client
    .from('environments')
    .select('id, project_id, name, kind, key_version, wrapped_dek, created_at, updated_at')
    .is('deleted_at', null)
    .order('created_at', { ascending: true });
  if (error) throw error;
  return (data as EnvironmentRow[]) ?? [];
}

export async function createEnvironment(
  client: SupabaseClient,
  userId: string,
  projectId: string,
  name: string,
  kind: EnvironmentKind,
): Promise<EnvironmentRow> {
  const { data, error } = await client
    .from('environments')
    .insert({ user_id: userId, project_id: projectId, name: name.trim(), kind })
    .select('id, project_id, name, kind, key_version, wrapped_dek, created_at, updated_at')
    .single();
  if (error) throw error;
  return data as EnvironmentRow;
}

export async function updateEnvironment(
  client: SupabaseClient,
  id: string,
  patch: { name?: string; kind?: EnvironmentKind },
): Promise<void> {
  const { error } = await client.from('environments').update(patch).eq('id', id);
  if (error) throw error;
}

export async function deleteEnvironment(client: SupabaseClient, id: string): Promise<void> {
  const { error } = await client
    .from('environments')
    .update({ deleted_at: new Date().toISOString() })
    .eq('id', id);
  if (error) throw error;
}

/**
 * Copies the environment record only. Values are encrypted with a per
 * environment key that this browser does not hold, so they are not copied.
 * Create the values again with `envnook push` in the new environment.
 */
export async function duplicateEnvironment(
  client: SupabaseClient,
  userId: string,
  source: EnvironmentRow,
): Promise<EnvironmentRow> {
  const { data, error } = await client
    .from('environments')
    .insert({
      user_id: userId,
      project_id: source.project_id,
      name: `${source.name} copy`.slice(0, 60),
      kind: source.kind,
    })
    .select('id, project_id, name, kind, key_version, wrapped_dek, created_at, updated_at')
    .single();
  if (error) throw error;
  return data as EnvironmentRow;
}

export async function countSecrets(client: SupabaseClient): Promise<number> {
  const { count, error } = await client
    .from('encrypted_variables')
    .select('id', { count: 'exact', head: true });
  if (error) throw error;
  return count ?? 0;
}

export async function listVariableNames(client: SupabaseClient, environmentId: string): Promise<string[]> {
  const { data, error } = await client
    .from('encrypted_variables')
    .select('variable_name')
    .eq('environment_id', environmentId)
    .order('variable_name', { ascending: true });
  if (error) throw error;
  return ((data as Array<{ variable_name: string }>) ?? []).map((row) => row.variable_name);
}

export interface VaultSetup {
  kdf_salt: string;
  kdf_params: { alg: string; m: number; t: number; p: number; v: number };
  wrapped_vault_key: string;
  wrap_iv: string;
  recovery_wrapped_vault_key: string;
  recovery_iv: string;
  recovery_salt: string;
  enc_version: number;
}

export async function saveVaultSetup(client: SupabaseClient, userId: string, setup: VaultSetup): Promise<void> {
  const { error } = await client.from('profiles').update(setup).eq('user_id', userId);
  if (error) throw error;
}

export interface VersionRowLite {
  id: string;
  version: number;
  variable_count: number;
  note: string | null;
  created_at: string;
}

export async function listVersions(client: SupabaseClient, environmentId: string): Promise<VersionRowLite[]> {
  const { data, error } = await client
    .from('environment_versions')
    .select('id, version, variable_count, note, created_at')
    .eq('environment_id', environmentId)
    .order('version', { ascending: false })
    .limit(20);
  if (error) throw error;
  return (data as VersionRowLite[]) ?? [];
}

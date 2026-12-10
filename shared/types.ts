/** Types shared by the web app and the CLI. */

export type EnvironmentKind = 'development' | 'staging' | 'production' | 'custom';

export interface Project {
  id: string;
  user_id: string;
  name: string;
  description: string | null;
  created_at: string;
  updated_at: string;
}

export interface Environment {
  id: string;
  project_id: string;
  user_id: string;
  name: string;
  kind: EnvironmentKind;
  wrapped_dek: string;
  dek_iv: string;
  key_version: number;
  created_at: string;
  updated_at: string;
}

export interface VariableRow {
  id: string;
  environment_id: string;
  variable_name: string;
  ciphertext: string;
  iv: string;
  alg: string;
  enc_version: number;
  value_version: number;
  updated_at: string;
}

export interface VersionRow {
  id: string;
  environment_id: string;
  version: number;
  variable_count: number;
  note: string | null;
  created_at: string;
}

export interface Profile {
  user_id: string;
  display_name: string | null;
  email: string | null;
  kdf_salt: string | null;
  kdf_params: { alg: string; m: number; t: number; p: number; v: number } | null;
  wrapped_vault_key: string | null;
  wrap_iv: string | null;
  recovery_wrapped_vault_key: string | null;
  recovery_iv: string | null;
  recovery_salt: string | null;
  enc_version: number;
  created_at: string;
  updated_at: string;
}

export interface WrappedKeyRow {
  ct: string;
  iv: string;
}

export interface PullResponse {
  environment: {
    id: string;
    name: string;
    kind: EnvironmentKind;
    project_id: string;
    project_name: string;
  };
  user_id: string;
  vault: WrappedKeyRow;
  dek: WrappedKeyRow;
  key_version: number;
  version: number;
  ciphertext: string;
  iv: string;
  enc_version: number;
  variables: Array<{ name: string; ciphertext: string; iv: string; enc_version: number; value_version: number }>;
  profile: {
    kdf_salt: string;
    kdf_params: { alg: string; m: number; t: number; p: number; v: number };
    wrapped_vault_key: string;
    wrap_iv: string;
  };
}

export interface PushVariable {
  name: string;
  ciphertext: string;
  iv: string;
  value_version: number;
}

export interface PushResponse {
  version: number;
  variable_count: number;
  environment_id: string;
}

export interface ApiErrorBody {
  error: string;
  code?: string;
}

export const ENVIRONMENTS: ReadonlyArray<{ value: EnvironmentKind; label: string }> = [
  { value: 'development', label: 'Development' },
  { value: 'staging', label: 'Staging' },
  { value: 'production', label: 'Production' },
  { value: 'custom', label: 'Custom' },
];

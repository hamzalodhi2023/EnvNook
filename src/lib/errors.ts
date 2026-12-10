const NETWORK_HINT =
  'Could not reach the database. Check your connection and the Supabase URL in .env.local.';

export function messageFor(error: unknown): string {
  if (error instanceof TypeError || (error instanceof Error && /failed to fetch/i.test(error.message))) {
    return NETWORK_HINT;
  }
  if (typeof error === 'string') {
    return /failed to fetch/i.test(error) ? NETWORK_HINT : error;
  }
  if (error instanceof Error) return error.message;
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string') {
      return /failed to fetch/i.test(message) ? NETWORK_HINT : message;
    }
  }
  return 'Something went wrong. Try again.';
}

export function isUniqueViolation(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const code = (error as { code?: unknown }).code;
  return code === '23505';
}

export function isPermissionError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const code = (error as { code?: unknown }).code;
  return code === '42501' || code === 'PGRST301';
}

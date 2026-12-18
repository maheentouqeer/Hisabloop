import { createClient } from '@supabase/supabase-js';
import type { Database } from '../../docs/database.types.ts';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

if (!url || !key) {
  throw new Error(
    'Missing VITE_SUPABASE_URL or VITE_SUPABASE_PUBLISHABLE_KEY. Copy .env.example to .env and fill them in.'
  );
}

export const supabase = createClient<Database>(url, key, {
  auth: { persistSession: true, autoRefreshToken: true },
});

type RpcName = keyof Database['public']['Functions'];
type RpcArgs<N extends RpcName> = Database['public']['Functions'][N]['Args'];

export class RpcError extends Error {
  constructor(public code: string, message: string) {
    super(message);
  }
}

/**
 * Call one of the backend RPCs and unwrap its { ok, data, error } envelope.
 * Throws RpcError with a user-readable message on any failure.
 */
export async function rpc<N extends RpcName>(name: N, args: RpcArgs<N>): Promise<Record<string, unknown>> {
  // The generated types describe every RPC as returning Json; the envelope is
  // documented in docs/HANDOFF.md. Callers narrow `data` to the shape they need.
  const { data, error } = await supabase.rpc(name, args as never);
  if (error) throw new RpcError('NETWORK_ERROR', error.message);
  const envelope = data as unknown as {
    ok: boolean;
    data: Record<string, unknown>;
    error: { code: string; message: string } | null;
  } | null;
  if (!envelope || !envelope.ok) {
    throw new RpcError(envelope?.error?.code || 'INTERNAL_ERROR', envelope?.error?.message || 'Request failed.');
  }
  return envelope.data;
}

export function newRequestId(): string {
  return crypto.randomUUID();
}

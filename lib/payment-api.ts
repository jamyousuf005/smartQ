import { createClient } from '@/lib/supabase/client';

export async function paymentApi<T>(path: string, method = 'GET'): Promise<T> {
  const { data: { session } } = await createClient().auth.getSession();
  if (!session) throw new Error('Please sign in again.');
  const response = await fetch(`/api/payments${path}`, {
    method, cache: 'no-store', headers: { Authorization: `Bearer ${session.access_token}` },
  });
  const json = await response.json().catch(() => null);
  if (!response.ok || !json?.success) throw new Error(json?.error || 'The payment service is unavailable. Please try again.');
  return json.data as T;
}

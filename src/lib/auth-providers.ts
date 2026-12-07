import "server-only";

/**
 * Which sign-in providers are switched on in the Supabase dashboard.
 * Lets the UI show "Continue with Google" only when it will actually work.
 */
export async function getAuthProviders(): Promise<{ google: boolean; email: boolean }> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return { google: false, email: false };
  try {
    const res = await fetch(`${url}/auth/v1/settings`, { headers: { apikey: key }, next: { revalidate: 60 } });
    if (!res.ok) return { google: false, email: true };
    const data = (await res.json()) as { external?: Record<string, boolean> };
    return { google: Boolean(data.external?.google), email: Boolean(data.external?.email) };
  } catch {
    return { google: false, email: true };
  }
}

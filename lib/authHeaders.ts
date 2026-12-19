import { mysupabase } from "@/Supabase/SupabaseConfig";

/** Browser helper: Authorization header for the logged-in user (refreshes an expired session). */
export async function getAuthHeaders(): Promise<Record<string, string>> {
  try {
    const { data } = await mysupabase.auth.getSession();
    const token = data?.session?.access_token;
    return token ? { Authorization: `Bearer ${token}` } : {};
  } catch {
    return {};
  }
}

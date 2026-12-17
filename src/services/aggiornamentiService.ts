import { getSupabaseClient } from "@/lib/supabase/client";

export async function aggiornamentiApi<T>(view?: string, action?: Record<string, unknown>): Promise<T> {
  const { data: { session } } = await getSupabaseClient().auth.getSession();
  if (!session?.access_token) throw new Error("Accedere a Studio Manager Pro");
  const response = await fetch("/api/aggiornamenti" + (view ? "?view=" + encodeURIComponent(view) : ""), {
    method: action ? "POST" : "GET",
    headers: { Authorization: "Bearer " + session.access_token, ...(action ? { "Content-Type": "application/json" } : {}) },
    ...(action ? { body: JSON.stringify(action) } : {}),
    cache: "no-store",
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || "Centro aggiornamenti non disponibile");
  return result as T;
}

export const AGGIORNAMENTI_EVENT = "smp-aggiornamenti-updated";
export function aggiornaBadge() { window.dispatchEvent(new Event(AGGIORNAMENTI_EVENT)); }

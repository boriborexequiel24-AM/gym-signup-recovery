import "server-only";
import { createClient } from "@supabase/supabase-js";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import type { Database } from "@/lib/database.types";
import { supabaseConfig } from "@/lib/config";

/** A client acting as the visitor, with their anonymous session in cookies. */
export async function createVisitorClient() {
  const cookieStore = await cookies();
  const { url, anonKey } = supabaseConfig();
  return createServerClient<Database>(url, anonKey, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) cookieStore.set(name, value, options);
        } catch {
          // Server Components can't set cookies; Server Actions and proxy.ts can.
        }
      },
    },
  });
}

/**
 * The database as server code with no visitor (webhook, worker, membership
 * API). Uses only the public key: it can call the secret-checked functions and
 * nothing else.
 */
export function createSystemDb() {
  const { url, anonKey } = supabaseConfig();
  return createClient<Database>(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  }).schema("gym");
}

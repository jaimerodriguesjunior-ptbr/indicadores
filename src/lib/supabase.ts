import { createClient, SupabaseClient } from "@supabase/supabase-js";

let browserClient: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !key) {
    throw new Error(
      "Credenciais do Supabase não configuradas. Preencha NEXT_PUBLIC_SUPABASE_URL e NEXT_PUBLIC_SUPABASE_ANON_KEY em .env.local."
    );
  }

  if (typeof window === "undefined") {
    return createClient(url, key, {
      auth: { persistSession: false },
    });
  }

  if (!browserClient) {
    browserClient = createClient(url, key);
  }
  return browserClient;
}

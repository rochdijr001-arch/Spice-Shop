import { createClient } from "@supabase/supabase-js";
import type { Database } from "./types";

const url = import.meta.env.VITE_SUPABASE_URL;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

/** False until VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY are set (.env.local). */
export const isSupabaseConfigured = Boolean(url && anonKey);

const inBrowser = typeof window !== "undefined";

// The page is rendered on the server first: there is no session there, so the client
// only persists / refreshes the session in the browser. Placeholder values keep imports
// from crashing when the env is missing; the app then shows a setup screen instead.
export const supabase = createClient<Database>(
  url || "http://localhost:54321",
  anonKey || "missing-anon-key",
  {
    auth: {
      persistSession: inBrowser,
      autoRefreshToken: inBrowser,
      detectSessionInUrl: inBrowser,
    },
  },
);

import type { Session } from "@supabase/supabase-js";
import { useQueryClient } from "@tanstack/react-query";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { isSupabaseConfigured, supabase } from "./supabase/client";
import { isNetworkError, readCache, writeCache } from "./offline";
import type { Tables } from "./supabase/types";

export type Profile = Tables<"profiles">;

interface AuthState {
  /** loading until the browser has read the stored session (always "loading" during SSR). */
  status: "loading" | "signedOut" | "signedIn";
  session: Session | null;
  profile: Profile | null;
  /** Set when signed in but the profile row is missing, inactive or unreadable. */
  profileError: "missing" | "inactive" | "error" | null;
  isOwner: boolean;
  signIn: (email: string, password: string) => Promise<string | null>;
  signOut: () => Promise<void>;
}

const Ctx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [profileError, setProfileError] = useState<AuthState["profileError"]>(null);
  const [profileLoaded, setProfileLoaded] = useState(false);

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    const { data } = supabase.auth.onAuthStateChange((_event, s) => {
      setSession(s);
      setReady(true);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  const userId = session?.user.id ?? null;
  useEffect(() => {
    // Profile fetch lives outside onAuthStateChange: calling Supabase inside that callback can deadlock.
    let cancelled = false;
    setProfile(null);
    setProfileError(null);
    setProfileLoaded(false);
    if (!userId) return;
    supabase
      .from("profiles")
      .select("id, full_name, role, active, created_at")
      .eq("id", userId)
      .maybeSingle()
      .then(({ data, error }) => {
        if (cancelled) return;
        // No internet: keep working with the profile seen last time on this device.
        const offline =
          error && isNetworkError(error) ? readCache<Profile>(`profile:${userId}`) : undefined;
        if (data) writeCache(`profile:${userId}`, data);
        if (offline) setProfile(offline);
        else if (error) setProfileError("error");
        else if (!data) setProfileError("missing");
        else if (!data.active) setProfileError("inactive");
        else setProfile(data);
        setProfileLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const signIn = useCallback(async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    return error ? error.message : null;
  }, []);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    queryClient.clear();
  }, [queryClient]);

  const status: AuthState["status"] = !ready
    ? "loading"
    : !session
      ? "signedOut"
      : profileLoaded
        ? "signedIn"
        : "loading";

  return (
    <Ctx.Provider
      value={{
        status,
        session,
        profile,
        profileError,
        isOwner: profile?.role === "owner",
        signIn,
        signOut,
      }}
    >
      {children}
    </Ctx.Provider>
  );
}

export function useAuth() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useAuth outside AuthProvider");
  return c;
}

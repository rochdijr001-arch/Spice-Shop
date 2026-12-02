// Per-user preferences: language and "large text". Applied at once from this device's
// copy, then synced with the user's row in user_settings (database/005_simplicity.sql)
// so they follow the user to another device. Without that table they stay local.
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { useAuth } from "./auth";
import { useI18n, type Lang } from "./i18n";
import { supabase } from "./supabase/client";

const LARGE_KEY = "spice-large-text";

interface Preferences {
  lang: Lang;
  largeText: boolean;
  setLanguage: (l: Lang) => void;
  setLargeText: (v: boolean) => void;
}

const Ctx = createContext<Preferences | null>(null);

export function PreferencesProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const { lang, setLang } = useI18n();
  const userId = session?.user.id ?? null;
  const [largeText, setLargeState] = useState(false);

  useEffect(() => setLargeState(localStorage.getItem(LARGE_KEY) === "1"), []);
  useEffect(() => {
    document.documentElement.classList.toggle("large-text", largeText);
    localStorage.setItem(LARGE_KEY, largeText ? "1" : "0");
  }, [largeText]);

  // The user's saved choice wins over this device's copy.
  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    void supabase
      .from("user_settings")
      .select("lang, large_text")
      .eq("user_id", userId)
      .maybeSingle()
      .then(({ data }) => {
        if (cancelled || !data) return;
        setLang(data.lang);
        setLargeState(data.large_text);
      });
    return () => {
      cancelled = true;
    };
  }, [userId, setLang]);

  const save = useCallback(
    (patch: { lang?: Lang; large_text?: boolean }) => {
      if (!userId) return;
      // Fire and forget: a missing table or no network must never block the screen.
      void supabase
        .from("user_settings")
        .upsert({ user_id: userId, ...patch }, { onConflict: "user_id" })
        .then(() => undefined);
    },
    [userId],
  );

  const value: Preferences = {
    lang,
    largeText,
    setLanguage: (l) => {
      setLang(l);
      save({ lang: l });
    },
    setLargeText: (v) => {
      setLargeState(v);
      save({ large_text: v });
    },
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function usePreferences() {
  const c = useContext(Ctx);
  if (!c) throw new Error("usePreferences outside PreferencesProvider");
  return c;
}

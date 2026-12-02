import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
export type Lang = "fr" | "ar";

interface I18n {
  lang: Lang;
  dir: "ltr" | "rtl";
  setLang: (l: Lang) => void;
  tx: (fr: string, ar: string) => string;
  pick: (n: { fr: string; ar: string }) => string;
}
const Ctx = createContext<I18n | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<Lang>("fr");
  useEffect(() => {
    const saved = localStorage.getItem("spice-lang");
    if (saved === "ar" || saved === "fr") setLang(saved);
  }, []);
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
    localStorage.setItem("spice-lang", lang);
  }, [lang]);
  const value: I18n = {
    lang,
    dir: lang === "ar" ? "rtl" : "ltr",
    setLang,
    tx: (fr, ar) => (lang === "ar" ? ar : fr),
    pick: (n) => n[lang],
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
export function useI18n() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useI18n outside provider");
  return c;
}

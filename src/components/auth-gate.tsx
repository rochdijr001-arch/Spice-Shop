import { Loader2, LogIn } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/lib/auth";
import { useI18n } from "@/lib/i18n";
import { isSupabaseConfigured } from "@/lib/supabase/client";

function Centered({ children }: { children: ReactNode }) {
  const { dir } = useI18n();
  return (
    <div dir={dir} className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="w-full max-w-sm">{children}</div>
    </div>
  );
}

function Brand() {
  const { tx } = useI18n();
  return (
    <div className="mb-6 flex flex-col items-center gap-2 text-center">
      <div className="bg-spice grid size-12 place-items-center rounded-2xl font-display text-2xl font-bold text-primary-foreground">
        S
      </div>
      <div className="font-display text-2xl font-bold">Spice Store</div>
      <div className="text-sm text-muted-foreground">
        {tx("Gestion de la boutique", "تصرف في المحل")}
      </div>
    </div>
  );
}

function LangSwitch() {
  const { lang, setLang } = useI18n();
  return (
    <div className="mt-4 text-center">
      <Button variant="link" size="sm" onClick={() => setLang(lang === "fr" ? "ar" : "fr")}>
        {lang === "fr" ? "العربية" : "Français"}
      </Button>
    </div>
  );
}

function LoginScreen() {
  const { signIn } = useAuth();
  const { tx } = useI18n();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const err = await signIn(email, password);
    setBusy(false);
    if (err) {
      setError(
        /invalid login credentials/i.test(err)
          ? tx("E-mail ou mot de passe incorrect.", "البريد الإلكتروني أو كلمة السر غير صحيحة.")
          : /email not confirmed/i.test(err)
            ? tx(
                "E-mail non confirmé. Confirmez-le dans Supabase.",
                "البريد غير مؤكد. أكده في Supabase.",
              )
            : err,
      );
    }
  };

  return (
    <Centered>
      <Brand />
      <Card className="shadow-card border-border/60">
        <CardContent className="p-6">
          <form onSubmit={submit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="email">{tx("E-mail", "البريد الإلكتروني")}</Label>
              <Input
                id="email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                dir="ltr"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="password">{tx("Mot de passe", "كلمة السر")}</Label>
              <Input
                id="password"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                dir="ltr"
              />
            </div>
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
            <Button type="submit" className="bg-spice w-full" disabled={busy}>
              {busy ? <Loader2 className="size-4 animate-spin" /> : <LogIn className="size-4" />}
              {tx("Se connecter", "دخول")}
            </Button>
          </form>
        </CardContent>
      </Card>
      <LangSwitch />
    </Centered>
  );
}

export function FullScreenLoader() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background">
      <Loader2 className="size-8 animate-spin text-primary" aria-label="Chargement" />
    </div>
  );
}

export function AuthGate({ children }: { children: ReactNode }) {
  const { status, profileError, signOut } = useAuth();
  const { tx } = useI18n();

  if (!isSupabaseConfigured) {
    return (
      <Centered>
        <Brand />
        <Card className="shadow-card border-border/60">
          <CardContent className="space-y-2 p-6 text-sm">
            <p className="font-semibold">
              {tx("Supabase n'est pas configuré", "Supabase غير مهيأ")}
            </p>
            <p className="text-muted-foreground">
              {tx(
                "Copiez .env.example en .env.local, renseignez VITE_SUPABASE_URL et VITE_SUPABASE_ANON_KEY, puis relancez le serveur.",
                "انسخ .env.example إلى .env.local واملأ VITE_SUPABASE_URL و VITE_SUPABASE_ANON_KEY ثم أعد تشغيل الخادم.",
              )}
            </p>
          </CardContent>
        </Card>
      </Centered>
    );
  }
  if (status === "loading") return <FullScreenLoader />;
  if (status === "signedOut") return <LoginScreen />;
  if (profileError) {
    return (
      <Centered>
        <Brand />
        <Card className="shadow-card border-border/60">
          <CardContent className="space-y-3 p-6 text-sm">
            <p className="font-semibold">
              {profileError === "inactive"
                ? tx("Ce compte est désactivé.", "هذا الحساب معطل.")
                : profileError === "missing"
                  ? tx("Profil introuvable.", "الملف الشخصي غير موجود.")
                  : tx("Impossible de lire le profil.", "تعذر قراءة الملف الشخصي.")}
            </p>
            {profileError !== "inactive" && (
              <p className="text-muted-foreground">
                {tx(
                  "Vérifiez que database/001_schema.sql a bien été exécuté dans le SQL Editor de Supabase.",
                  "تأكد من تنفيذ database/001_schema.sql في SQL Editor في Supabase.",
                )}
              </p>
            )}
            <Button variant="outline" className="w-full" onClick={() => void signOut()}>
              {tx("Se déconnecter", "خروج")}
            </Button>
          </CardContent>
        </Card>
      </Centered>
    );
  }
  return <>{children}</>;
}

import { Switch } from "@/components/ui/switch";
import { useI18n } from "@/lib/i18n";
import { usePreferences } from "@/lib/preferences";
import { cn } from "@/lib/utils";

/** Language and text size, saved for the signed-in user. */
export function PreferencesForm() {
  const { tx } = useI18n();
  const { lang, setLanguage, largeText, setLargeText } = usePreferences();
  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <p className="text-sm font-medium">{tx("Langue par défaut", "اللغة الافتراضية")}</p>
        <div className="grid grid-cols-2 gap-2" role="radiogroup">
          {(
            [
              ["fr", "Français"],
              ["ar", "العربية"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={lang === value}
              onClick={() => setLanguage(value)}
              className={cn(
                "h-14 rounded-xl border text-lg font-semibold transition",
                lang === value
                  ? "border-primary bg-primary text-primary-foreground"
                  : "bg-card hover:border-primary",
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <label className="flex items-center justify-between gap-4 rounded-xl border p-4">
        <span>
          <span className="block font-medium">{tx("Grand texte", "خط كبير")}</span>
          <span className="block text-sm text-muted-foreground">
            {tx("Agrandit tout l'écran pour mieux lire.", "تكبير كامل الشاشة لقراءة أسهل.")}
          </span>
        </span>
        <Switch
          checked={largeText}
          onCheckedChange={setLargeText}
          aria-label={tx("Grand texte", "خط كبير")}
        />
      </label>
      <p className="text-xs text-muted-foreground">
        {tx(
          "Enregistré pour votre compte : vous retrouvez vos réglages sur chaque appareil.",
          "محفوظ في حسابك: تجد إعداداتك على كل جهاز.",
        )}
      </p>
    </div>
  );
}

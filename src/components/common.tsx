import {
  AlertCircle,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  RotateCw,
  type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { errorMessage } from "@/lib/api";
import { stockStatus } from "@/lib/calc";
import { daysUntil } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string | undefined;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <h1 className="font-display text-2xl font-bold md:text-3xl">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

/** Change vs the previous period: arrow + % (+ colour), "lower is better" when `invert`. */
export function Delta({ value, invert = false }: { value: number | null; invert?: boolean }) {
  const { tx } = useI18n();
  if (value === null)
    return (
      <span className="text-xs text-muted-foreground">
        {tx("— vs période préc.", "— مقارنة بالفترة السابقة")}
      </span>
    );
  const rounded = Math.round(value);
  const good = invert ? rounded < 0 : rounded > 0;
  const Icon = rounded > 0 ? ArrowUp : rounded < 0 ? ArrowDown : ArrowRight;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-0.5 text-xs font-medium",
        rounded === 0 ? "text-muted-foreground" : good ? "text-success" : "text-destructive",
      )}
    >
      <Icon className="size-3" aria-hidden />
      {rounded > 0 ? "+" : ""}
      {rounded} %{" "}
      <span className="font-normal text-muted-foreground">
        {tx("vs période préc.", "مقارنة بالفترة السابقة")}
      </span>
    </span>
  );
}

export function Kpi({
  label,
  value,
  hint,
  icon,
  tone = "default",
  delta,
  invert,
}: {
  label: string;
  value: string;
  hint?: string | undefined;
  icon?: ReactNode;
  tone?: "default" | "primary" | "accent" | "warn";
  /** % change vs previous period; omit to hide, null shows "—". */
  delta?: number | null | undefined;
  invert?: boolean;
}) {
  return (
    <Card className="shadow-card border-border/60">
      <CardContent className="flex items-start justify-between gap-3 p-5">
        <div className="min-w-0">
          <p className="text-sm text-muted-foreground">{label}</p>
          <p className="mt-1 truncate font-display text-2xl font-bold">{value}</p>
          {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
          {delta !== undefined && (
            <div className="mt-1">
              <Delta value={delta} invert={invert ?? false} />
            </div>
          )}
        </div>
        {icon && (
          <div
            className={cn(
              "grid size-10 shrink-0 place-items-center rounded-xl",
              tone === "primary" && "bg-primary/10 text-primary",
              tone === "accent" && "bg-accent/30 text-accent-foreground",
              tone === "warn" && "bg-destructive/10 text-destructive",
              tone === "default" && "bg-muted text-foreground",
            )}
          >
            {icon}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export function StockBadge({ stockG, minG }: { stockG: number; minG: number }) {
  const { tx } = useI18n();
  const s = stockStatus(stockG, minG);
  if (s === "low")
    return (
      <Badge className="bg-destructive text-destructive-foreground hover:bg-destructive">
        {tx("Stock bas", "مخزون منخفض")}
      </Badge>
    );
  if (s === "reorder")
    return (
      <Badge className="bg-warning text-warning-foreground hover:bg-warning">
        {tx("À commander", "إعادة الطلب قريبا")}
      </Badge>
    );
  return (
    <Badge className="bg-success text-success-foreground hover:bg-success">{tx("OK", "جيد")}</Badge>
  );
}

/** Expired / expiring within `warnDays` days; nothing when far away or unknown. */
export function ExpiryBadge({ date, warnDays = 30 }: { date: string | null; warnDays?: number }) {
  const { tx } = useI18n();
  if (!date) return null;
  const d = daysUntil(date);
  if (d < 0) return <Badge variant="destructive">{tx("Périmé", "منتهي الصلاحية")}</Badge>;
  if (d <= warnDays)
    return (
      <Badge className="bg-warning text-warning-foreground hover:bg-warning">
        {d === 0
          ? tx("Expire aujourd'hui", "ينتهي اليوم")
          : tx(`Expire dans ${d} j`, `ينتهي بعد ${d} يوم`)}
      </Badge>
    );
  return null;
}

/** Loading spinner, or error with retry, for a React Query result. Renders children once data is there. */
export function QueryState({
  query,
  children,
  rows = 4,
}: {
  query: { isPending: boolean; isError: boolean; error: unknown; refetch: () => unknown };
  children: ReactNode;
  rows?: number;
}) {
  const { tx } = useI18n();
  if (query.isPending)
    return (
      <div className="space-y-2" aria-busy="true">
        {Array.from({ length: rows }, (_, i) => (
          <Skeleton key={i} className="h-9 w-full" />
        ))}
      </div>
    );
  if (query.isError)
    return (
      <div
        role="alert"
        className="flex flex-col items-start gap-2 rounded-xl border border-destructive/40 bg-destructive/5 p-4 text-sm"
      >
        <div className="flex items-center gap-2 font-medium text-destructive">
          <AlertCircle className="size-4" />
          {tx("Erreur de chargement", "خطأ في التحميل")}
        </div>
        <p className="text-muted-foreground">{errorMessage(query.error, tx)}</p>
        <Button size="sm" variant="outline" onClick={() => void query.refetch()}>
          <RotateCw className="size-3" />
          {tx("Réessayer", "إعادة المحاولة")}
        </Button>
      </div>
    );
  return <>{children}</>;
}

export function Section({
  title,
  children,
  action,
  className,
}: {
  title: string;
  children: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <Card className={cn("shadow-card border-border/60", className)}>
      <div className="flex items-center justify-between gap-2 px-5 pt-5">
        <h2 className="font-display text-lg font-semibold">{title}</h2>
        {action}
      </div>
      <CardContent className="p-5">{children}</CardContent>
    </Card>
  );
}

/** Friendly "nothing here yet" box with one clear next step. */
export function EmptyState({
  icon: Icon,
  title,
  text,
  action,
  compact = false,
}: {
  icon: LucideIcon;
  title: string;
  text?: string | undefined;
  action?: ReactNode;
  compact?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center gap-2 rounded-2xl border border-dashed bg-card/50 text-center",
        compact ? "p-5" : "p-8",
      )}
    >
      <div
        className={cn(
          "grid place-items-center rounded-full bg-primary/10 text-primary",
          compact ? "size-10" : "size-14",
        )}
      >
        <Icon className={compact ? "size-5" : "size-7"} aria-hidden />
      </div>
      <p className={cn("font-semibold", !compact && "text-lg")}>{title}</p>
      {text && <p className="max-w-md text-sm text-muted-foreground">{text}</p>}
      {action && <div className="mt-2 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}

export function head(title: string, description: string) {
  return {
    meta: [
      { title: `${title} · Spice Store` },
      { name: "description", content: description },
      { property: "og:title", content: `${title} · Spice Store` },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  };
}

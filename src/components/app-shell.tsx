import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import {
  BarChart3,
  ClipboardList,
  FileText,
  Landmark,
  Users,
  LayoutDashboard,
  LogOut,
  Maximize,
  Minimize,
  Package,
  Receipt,
  Settings,
  ShoppingCart,
  SlidersHorizontal,
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { OfflineStatus } from "@/components/offline-status";
import { PreferencesForm } from "@/components/preferences-form";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useShopSettings } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useI18n } from "@/lib/i18n";
import { usePreferences } from "@/lib/preferences";
import { cn } from "@/lib/utils";

const NAV = [
  {
    fr: "Vente",
    ar: "البيع",
    items: [
      { to: "/", fr: "Tableau de bord", ar: "لوحة القيادة", icon: LayoutDashboard },
      { to: "/sales", fr: "Caisse", ar: "نقطة البيع", icon: ShoppingCart },
      { to: "/sales-history", fr: "Historique ventes", ar: "سجل المبيعات", icon: Receipt },
      { to: "/customers", fr: "Clients & crédit", ar: "الحرفاء والديون", icon: Users },
    ],
  },
  {
    fr: "Fin de journée",
    ar: "نهاية اليوم",
    items: [
      { to: "/cash-closing", fr: "Clôture de caisse", ar: "غلق الصندوق", icon: Landmark },
      { to: "/daily-summary", fr: "Résumé du jour", ar: "ملخص اليوم", icon: FileText },
    ],
  },
  {
    fr: "Gestion",
    ar: "التصرف",
    items: [
      { to: "/stock", fr: "Stock", ar: "المخزون", icon: Package },
      { to: "/purchase-order", fr: "Bon de commande", ar: "طلب شراء", icon: ClipboardList },
      { to: "/analytics", fr: "Analyses", ar: "التحليلات", icon: BarChart3 },
      { to: "/settings", fr: "Paramètres", ar: "الإعدادات", icon: Settings },
    ],
  },
] as const;

/** The only pages a cashier can open: the till and today's own sales. */
const CASHIER_PATHS = ["/sales", "/sales-history"] as const;

function LangToggle() {
  const { lang, setLanguage } = usePreferences();
  return (
    <Button
      variant="outline"
      size="sm"
      onClick={() => setLanguage(lang === "fr" ? "ar" : "fr")}
      aria-label="Langue / اللغة"
    >
      {lang === "fr" ? "العربية" : "Français"}
    </Button>
  );
}

function ShopMark({ className }: { className?: string }) {
  const logo = useShopSettings().data?.logo_url;
  if (logo)
    return (
      <img
        src={logo}
        alt=""
        className={cn("size-9 shrink-0 rounded-xl border bg-white object-contain", className)}
      />
    );
  return (
    <div
      className={cn(
        "bg-spice grid size-9 shrink-0 place-items-center rounded-xl font-display text-lg font-bold text-primary-foreground",
        className,
      )}
    >
      S
    </div>
  );
}

function UserBox() {
  const { profile, session, isOwner, signOut } = useAuth();
  const { tx } = useI18n();
  return (
    <div className="flex items-center justify-between gap-2 rounded-lg px-1 py-1 text-xs">
      <div className="min-w-0">
        <div className="truncate font-medium text-sidebar-foreground">
          {profile?.full_name || session?.user.email}
        </div>
        <div className="text-sidebar-foreground/60">
          {isOwner ? tx("Propriétaire", "صاحب المحل") : tx("Caissier", "كاشير")} · TND
        </div>
      </div>
      <Button
        variant="ghost"
        size="icon"
        className="size-8 shrink-0"
        aria-label={tx("Se déconnecter", "خروج")}
        title={tx("Se déconnecter", "خروج")}
        onClick={() => void signOut()}
      >
        <LogOut className="size-4" />
      </Button>
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const { isOwner } = useAuth();
  return isOwner ? <OwnerShell>{children}</OwnerShell> : <CashierShell>{children}</CashierShell>;
}

function OwnerShell({ children }: { children: ReactNode }) {
  const { tx, dir } = useI18n();
  const shop = useShopSettings().data;
  const shopName = shop?.name || "Spice Store";
  const path = useRouterState({ select: (r) => r.location.pathname });
  const navigate = useNavigate();
  const needsSetup = shop?.setup_done === false;

  // First launch: send the owner to the setup assistant once.
  useEffect(() => {
    if (needsSetup && path !== "/setup") void navigate({ to: "/setup", replace: true });
  }, [needsSetup, path, navigate]);

  if (path === "/setup")
    return (
      <div className="min-h-screen w-full px-4" dir={dir}>
        <div className="flex justify-end py-3">
          <LangToggle />
        </div>
        {children}
      </div>
    );

  return (
    <SidebarProvider>
      <div className="flex min-h-screen w-full" dir={dir}>
        <Sidebar collapsible="icon" side={dir === "rtl" ? "right" : "left"}>
          <SidebarHeader>
            <div className="flex items-center gap-2 px-1 py-2">
              <ShopMark />
              <div className="min-w-0 group-data-[collapsible=icon]:hidden">
                <div className="truncate font-display text-lg font-bold leading-tight">
                  {shopName}
                </div>
                <div className="truncate text-xs text-sidebar-foreground/70">
                  {tx("Gestion de la boutique", "تصرف في المحل")}
                </div>
              </div>
            </div>
          </SidebarHeader>
          <SidebarContent>
            {NAV.map((g) => (
              <SidebarGroup key={g.fr}>
                <SidebarGroupLabel>{tx(g.fr, g.ar)}</SidebarGroupLabel>
                <SidebarGroupContent>
                  <SidebarMenu>
                    {g.items.map((n) => (
                      <SidebarMenuItem key={n.to}>
                        <SidebarMenuButton
                          asChild
                          isActive={path === n.to}
                          tooltip={tx(n.fr, n.ar)}
                        >
                          <Link to={n.to}>
                            <n.icon className="size-4" />
                            <span>{tx(n.fr, n.ar)}</span>
                          </Link>
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                    ))}
                  </SidebarMenu>
                </SidebarGroupContent>
              </SidebarGroup>
            ))}
          </SidebarContent>
          <SidebarFooter className="group-data-[collapsible=icon]:hidden">
            <UserBox />
          </SidebarFooter>
        </Sidebar>
        <div className="flex min-w-0 flex-1 flex-col">
          <header
            data-print="hide"
            className="sticky top-0 z-10 flex h-14 items-center justify-between gap-2 border-b bg-background/85 px-3 backdrop-blur"
          >
            <SidebarTrigger />
            <div className="flex items-center gap-2">
              <OfflineStatus />
              <LangToggle />
            </div>
          </header>
          <main className="flex-1 p-4 md:p-6">{children}</main>
        </div>
      </div>
    </SidebarProvider>
  );
}

function useFullscreen() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const sync = () => setOn(!!document.fullscreenElement);
    sync();
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);
  const toggle = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen?.().catch(() => undefined);
  };
  return { on, toggle };
}

/**
 * Cashier mode: a single top bar, no sidebar, only the till and today's own sales.
 * Any other address sends the cashier back to the till.
 */
function CashierShell({ children }: { children: ReactNode }) {
  const { tx, dir } = useI18n();
  const { profile, signOut } = useAuth();
  const shopName = useShopSettings().data?.name || "Spice Store";
  const path = useRouterState({ select: (r) => r.location.pathname });
  const navigate = useNavigate();
  const fullscreen = useFullscreen();
  const [prefsOpen, setPrefsOpen] = useState(false);
  const allowed = (CASHIER_PATHS as readonly string[]).includes(path);

  useEffect(() => {
    if (!allowed) void navigate({ to: "/sales", replace: true });
  }, [allowed, navigate]);

  const tab = (to: (typeof CASHIER_PATHS)[number], label: string, Icon: typeof Receipt) => (
    <Link
      to={to}
      className={cn(
        "flex h-11 items-center gap-2 rounded-xl px-4 text-sm font-semibold transition",
        path === to ? "bg-primary text-primary-foreground" : "hover:bg-muted",
      )}
    >
      <Icon className="size-4" />
      <span>{label}</span>
    </Link>
  );

  return (
    <div className="flex min-h-screen w-full flex-col" dir={dir}>
      <header
        data-print="hide"
        className="sticky top-0 z-10 flex h-16 items-center gap-2 border-b bg-background/90 px-3 backdrop-blur"
      >
        <ShopMark className="hidden sm:grid" />
        <span className="hidden truncate font-display text-lg font-bold md:block">{shopName}</span>
        <nav className="flex gap-1 md:ms-4">
          {tab("/sales", tx("Caisse", "نقطة البيع"), ShoppingCart)}
          {tab("/sales-history", tx("Mes ventes du jour", "مبيعاتي اليوم"), Receipt)}
        </nav>
        <div className="ms-auto flex items-center gap-1">
          <OfflineStatus />
          <span className="hidden max-w-40 truncate text-sm text-muted-foreground lg:block">
            {profile?.full_name}
          </span>
          <Button
            variant="ghost"
            size="icon"
            className="size-11"
            onClick={() => setPrefsOpen(true)}
            aria-label={tx("Préférences", "التفضيلات")}
            title={tx("Préférences", "التفضيلات")}
          >
            <SlidersHorizontal className="size-5" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="size-11"
            onClick={fullscreen.toggle}
            aria-label={
              fullscreen.on
                ? tx("Quitter le plein écran", "الخروج من ملء الشاشة")
                : tx("Plein écran", "ملء الشاشة")
            }
            title={
              fullscreen.on
                ? tx("Quitter le plein écran", "الخروج من ملء الشاشة")
                : tx("Plein écran", "ملء الشاشة")
            }
          >
            {fullscreen.on ? <Minimize className="size-5" /> : <Maximize className="size-5" />}
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="size-11"
            aria-label={tx("Se déconnecter", "خروج")}
            title={tx("Se déconnecter", "خروج")}
            onClick={() => void signOut()}
          >
            <LogOut className="size-5" />
          </Button>
        </div>
      </header>
      <main className="flex-1 p-3 md:p-4">{allowed ? children : null}</main>
      <Dialog open={prefsOpen} onOpenChange={setPrefsOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{tx("Préférences", "التفضيلات")}</DialogTitle>
          </DialogHeader>
          <PreferencesForm />
        </DialogContent>
      </Dialog>
    </div>
  );
}

import { Link, useRouterState } from "@tanstack/react-router";
import {
  BarChart3,
  LayoutDashboard,
  LogOut,
  Package,
  Receipt,
  Settings,
  ShoppingCart,
} from "lucide-react";
import type { ReactNode } from "react";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import { Button } from "@/components/ui/button";
import { useShopSettings } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useI18n } from "@/lib/i18n";

const NAV = [
  { to: "/", fr: "Tableau de bord", ar: "لوحة القيادة", icon: LayoutDashboard, ownerOnly: false },
  { to: "/sales", fr: "Caisse", ar: "نقطة البيع", icon: ShoppingCart, ownerOnly: false },
  {
    to: "/sales-history",
    fr: "Historique ventes",
    ar: "سجل المبيعات",
    icon: Receipt,
    ownerOnly: false,
  },
  { to: "/stock", fr: "Stock", ar: "المخزون", icon: Package, ownerOnly: false },
  { to: "/analytics", fr: "Analyses", ar: "التحليلات", icon: BarChart3, ownerOnly: true },
  { to: "/settings", fr: "Paramètres", ar: "الإعدادات", icon: Settings, ownerOnly: true },
] as const;

function LangToggle() {
  const { lang, setLang } = useI18n();
  return (
    <Button
      variant="outline"
      size="sm"
      onClick={() => setLang(lang === "fr" ? "ar" : "fr")}
      aria-label="Langue / اللغة"
    >
      {lang === "fr" ? "العربية" : "Français"}
    </Button>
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
  const { tx, dir } = useI18n();
  const { isOwner } = useAuth();
  const shopName = useShopSettings().data?.name || "Spice Store";
  const path = useRouterState({ select: (r) => r.location.pathname });
  return (
    <SidebarProvider>
      <div className="flex min-h-screen w-full" dir={dir}>
        <Sidebar collapsible="icon" side={dir === "rtl" ? "right" : "left"}>
          <SidebarHeader>
            <div className="flex items-center gap-2 px-1 py-2">
              <div className="bg-spice grid size-9 shrink-0 place-items-center rounded-xl font-display text-lg font-bold text-primary-foreground">
                S
              </div>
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
            <SidebarGroup>
              <SidebarGroupContent>
                <SidebarMenu>
                  {NAV.filter((n) => isOwner || !n.ownerOnly).map((n) => (
                    <SidebarMenuItem key={n.to}>
                      <SidebarMenuButton asChild isActive={path === n.to} tooltip={tx(n.fr, n.ar)}>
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
          </SidebarContent>
          <SidebarFooter className="group-data-[collapsible=icon]:hidden">
            <UserBox />
          </SidebarFooter>
        </Sidebar>
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-10 flex h-14 items-center justify-between gap-2 border-b bg-background/85 px-3 backdrop-blur">
            <SidebarTrigger />
            <LangToggle />
          </header>
          <main className="flex-1 p-4 md:p-6">{children}</main>
        </div>
      </div>
    </SidebarProvider>
  );
}

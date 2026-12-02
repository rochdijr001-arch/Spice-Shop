import { createFileRoute } from "@tanstack/react-router";
import { Lock } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { head, PageHeader, QueryState, Section } from "@/components/common";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  errorMessage,
  useProfiles,
  useShopSettings,
  useUpdateProfile,
  useUpdateShopSettings,
} from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/settings")({
  head: () => head("Paramètres", "Coordonnées de la boutique et équipe."),
  component: SettingsPage,
});

function SettingsPage() {
  const { isOwner } = useAuth();
  const { tx } = useI18n();
  if (!isOwner) {
    return (
      <div className="mx-auto max-w-xl py-16 text-center">
        <Lock className="mx-auto mb-3 size-8 text-muted-foreground" />
        <h1 className="font-display text-xl font-bold">
          {tx("Accès réservé au propriétaire", "الدخول لصاحب المحل فقط")}
        </h1>
      </div>
    );
  }
  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <PageHeader title={tx("Paramètres", "الإعدادات")} />
      <ShopForm />
      <Team />
    </div>
  );
}

function ShopForm() {
  const { tx } = useI18n();
  const shop = useShopSettings();
  const save = useUpdateShopSettings();
  const [f, setF] = useState({ name: "", address: "", phone: "", tax_id: "", receipt_footer: "" });
  useEffect(() => {
    if (shop.data)
      setF({
        name: shop.data.name,
        address: shop.data.address,
        phone: shop.data.phone,
        tax_id: shop.data.tax_id,
        receipt_footer: shop.data.receipt_footer,
      });
  }, [shop.data]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!f.name.trim())
      return void toast.error(tx("Le nom de la boutique est obligatoire.", "اسم المحل إجباري."));
    save.mutate(
      {
        name: f.name.trim(),
        address: f.address.trim(),
        phone: f.phone.trim(),
        tax_id: f.tax_id.trim(),
        receipt_footer: f.receipt_footer.trim(),
      },
      {
        onSuccess: () => toast.success(tx("Paramètres enregistrés", "تم حفظ الإعدادات")),
        onError: (err) => toast.error(errorMessage(err, tx)),
      },
    );
  };
  const field = (k: keyof typeof f, label: string, dir?: "ltr") => (
    <div className="space-y-1.5">
      <Label htmlFor={`shop-${k}`}>{label}</Label>
      <Input
        id={`shop-${k}`}
        value={f[k]}
        onChange={(e) => setF((x) => ({ ...x, [k]: e.target.value }))}
        {...(dir ? { dir } : {})}
      />
    </div>
  );

  return (
    <Section title={tx("Boutique (imprimé sur les reçus)", "المحل (يطبع على الوصل)")}>
      <QueryState query={shop}>
        {shop.data === null ? (
          <p className="text-sm text-muted-foreground">
            {tx(
              "Exécutez database/002_analytics.sql dans Supabase pour activer ces paramètres.",
              "نفذ database/002_analytics.sql في Supabase لتفعيل هذه الإعدادات.",
            )}
          </p>
        ) : (
          <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
            {field("name", tx("Nom", "الاسم"))}
            {field("phone", tx("Téléphone", "الهاتف"), "ltr")}
            {field("address", tx("Adresse", "العنوان"))}
            {field("tax_id", tx("Matricule fiscal", "المعرف الجبائي"), "ltr")}
            <div className="sm:col-span-2">
              {field("receipt_footer", tx("Message en bas du reçu", "رسالة أسفل الوصل"))}
            </div>
            <div className="sm:col-span-2">
              <Button type="submit" className="bg-spice" disabled={save.isPending}>
                {tx("Enregistrer", "حفظ")}
              </Button>
            </div>
          </form>
        )}
      </QueryState>
    </Section>
  );
}

function Team() {
  const { tx } = useI18n();
  const { session } = useAuth();
  const profiles = useProfiles();
  const update = useUpdateProfile();
  const change = (id: string, patch: { role?: "owner" | "cashier"; active?: boolean }) =>
    update.mutate(
      { id, patch },
      {
        onSuccess: () => toast.success(tx("Équipe mise à jour", "تم تحديث الفريق")),
        onError: (err) => toast.error(errorMessage(err, tx)),
      },
    );

  return (
    <Section title={tx("Équipe", "الفريق")}>
      <QueryState query={profiles}>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{tx("Nom", "الاسم")}</TableHead>
                <TableHead>{tx("Rôle", "الدور")}</TableHead>
                <TableHead>{tx("Actif", "نشط")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {profiles.data?.map((p) => (
                <TableRow key={p.id}>
                  <TableCell className="font-medium">
                    {p.full_name || "—"}
                    {p.id === session?.user.id && (
                      <Badge variant="secondary" className="ms-2">
                        {tx("Vous", "أنت")}
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell>
                    <Select
                      value={p.role}
                      onValueChange={(v) => change(p.id, { role: v as "owner" | "cashier" })}
                      disabled={update.isPending}
                    >
                      <SelectTrigger className="w-40" aria-label={tx("Rôle", "الدور")}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="owner">{tx("Propriétaire", "صاحب المحل")}</SelectItem>
                        <SelectItem value="cashier">{tx("Caissier", "كاشير")}</SelectItem>
                      </SelectContent>
                    </Select>
                  </TableCell>
                  <TableCell>
                    <Switch
                      checked={p.active}
                      onCheckedChange={(v) => change(p.id, { active: v })}
                      disabled={update.isPending}
                      aria-label={tx("Actif", "نشط")}
                    />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
        <p className="mt-3 text-xs text-muted-foreground">
          {tx(
            "Pour ajouter un caissier : Supabase > Authentication > Users > Add user (cocher « Auto Confirm »). Il apparaît ici comme caissier.",
            "لإضافة كاشير: Supabase > Authentication > Users > Add user (اختر «Auto Confirm»). يظهر هنا ككاشير.",
          )}
        </p>
      </QueryState>
    </Section>
  );
}

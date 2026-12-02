import { MessageCircle, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n";
import { whatsappLink } from "@/lib/whatsapp";

/** Opens WhatsApp with the message ready to send (to `phone`, or a contact chosen in WhatsApp). */
export function WhatsAppButton({
  phone,
  text,
  label,
  size = "default",
  variant = "outline",
}: {
  phone?: string | null | undefined;
  text: string;
  label?: string;
  size?: "default" | "sm" | "lg";
  variant?: "outline" | "default" | "secondary";
}) {
  const { tx } = useI18n();
  return (
    <Button asChild size={size} variant={variant}>
      <a href={whatsappLink(phone, text)} target="_blank" rel="noopener noreferrer">
        <MessageCircle className="size-4" />
        {label ?? tx("WhatsApp", "واتساب")}
      </a>
    </Button>
  );
}

export function PrintButton({ label }: { label?: string }) {
  const { tx } = useI18n();
  return (
    <Button variant="outline" onClick={() => window.print()}>
      <Printer className="size-4" />
      {label ?? tx("Imprimer", "طباعة")}
    </Button>
  );
}

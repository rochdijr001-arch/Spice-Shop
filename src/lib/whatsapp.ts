// WhatsApp share links (wa.me) with a prefilled message. No API key, no account:
// the link opens WhatsApp on the phone or WhatsApp Web with the text ready to send.

/**
 * International number for wa.me (digits only). Tunisian numbers are 8 digits:
 * "22 123 456" -> "21622123456"; "+216 22…" and "00216 22…" give the same.
 * Empty / unusable -> "" (WhatsApp then asks which contact to send to).
 */
export function normalizePhone(raw: string | null | undefined): string {
  let d = (raw ?? "").replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (d.length === 8) d = `216${d}`;
  return d.length >= 8 ? d : "";
}

export function whatsappLink(phone: string | null | undefined, text: string): string {
  return `https://wa.me/${normalizePhone(phone)}?text=${encodeURIComponent(text)}`;
}

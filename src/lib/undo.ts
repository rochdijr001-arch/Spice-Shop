// "Annuler" toast: actions happen at once (no "are you sure?"), and the user gets
// 10 seconds to undo them instead.
import { toast } from "sonner";

export const UNDO_MS = 10_000;

export function undoToast(
  message: string,
  onUndo: () => void,
  tx: (fr: string, ar: string) => string,
  description?: string,
) {
  toast.success(message, {
    ...(description ? { description } : {}),
    duration: UNDO_MS,
    action: { label: tx("Annuler", "تراجع"), onClick: onUndo },
  });
}

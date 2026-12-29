import { Platform } from "react-native";

// Paseo exposes draft writes but no placeholder or unmodified Tab binding.
// Constrain both to the one textarea beside this mounted pill.
interface Node {
  parentElement: Node | null;
  querySelectorAll(selector: string): ArrayLike<Field>;
}
interface Key {
  key: string;
  isComposing: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  preventDefault(): void;
  stopPropagation(): void;
}
interface Field {
  value: string;
  placeholder: string;
  addEventListener(type: string, fn: (event: Key) => void, capture: boolean): void;
  removeEventListener(type: string, fn: (event: Key) => void, capture: boolean): void;
}

export function preview(anchor: unknown, text: string, accept: () => void, clear: () => void) {
  if (Platform.OS !== "web") return;
  for (let node = anchor as Node | null; node; node = node.parentElement) {
    const fields = node.querySelectorAll('[data-testid="message-input-root"] textarea');
    if (!fields.length) continue;
    const field = fields[0];
    if (fields.length !== 1 || field.value) return;
    const old = field.placeholder;
    const hint = text.replace(/\s+/g, " ") + "  ⇥ Tab";
    field.placeholder = hint;
    const key = (e: Key) => {
      if (field.value || field.placeholder !== hint || e.isComposing ||
          e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      if (e.key === "Tab" || e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        if (e.key === "Tab") accept();
        else clear();
      }
    };
    field.addEventListener("keydown", key, true);
    return () => {
      field.removeEventListener("keydown", key, true);
      if (field.placeholder === hint) field.placeholder = old;
    };
  }
}

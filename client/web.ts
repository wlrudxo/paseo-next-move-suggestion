// Paseo exposes draft writes but no placeholder or unmodified Tab binding.
// Keep the editor's themed placeholder, letting wrapped lines size the empty field.
const selector = ".paseo-prompt-editor[data-empty][data-next-move]";
const styles = `
  ${selector}::before { display: none; }
  ${selector}::after {
    content: attr(aria-placeholder);
    display: block;
    margin-top: -1lh;
    overflow-wrap: anywhere;
    color: var(--paseo-prompt-placeholder);
    pointer-events: none;
  }`;

export function preview(anchor: unknown, text: string, accept: () => void, clear: () => void) {
  for (let node = anchor as HTMLElement | null; node; node = node.parentElement) {
    const roots = node.querySelectorAll('[data-testid="message-input-root"]');
    if (!roots.length) continue;
    if (roots.length !== 1) return;
    const fields = roots[0].querySelectorAll<HTMLElement>('.paseo-prompt-editor[contenteditable="true"][aria-placeholder]');
    const field = fields[0];
    if (fields.length !== 1 || !field.hasAttribute("data-empty")) return;
    const old = field.getAttribute("aria-placeholder")!;
    const hint = text.replace(/\s+/g, " ") + "  ⇥\u00a0Tab";
    const style = field.ownerDocument.createElement("style");
    style.textContent = styles;
    field.ownerDocument.head.append(style);
    field.setAttribute("data-next-move", "");
    field.setAttribute("aria-placeholder", hint);
    const key = (e: KeyboardEvent) => {
      if (!field.matches(selector) || field.getAttribute("aria-placeholder") !== hint ||
          e.isComposing || e.keyCode === 229 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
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
      field.removeAttribute("data-next-move");
      style.remove();
      if (field.getAttribute("aria-placeholder") === hint) field.setAttribute("aria-placeholder", old);
    };
  }
}

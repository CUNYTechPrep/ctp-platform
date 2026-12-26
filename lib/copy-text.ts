/** Browsers have a clipboard only on https and localhost. Anywhere else the old way still works. */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Not allowed, so try the other way.
  }
  const before = document.activeElement;
  const box = document.createElement("textarea");
  box.value = text;
  box.readOnly = true;
  box.className = "fixed top-0 opacity-0";
  // Inside an open dialog, because a dialog takes the focus back from anything outside it.
  (before?.closest("[role=dialog]") ?? document.body).appendChild(box);
  box.select();
  const worked = document.execCommand("copy");
  box.remove();
  if (before instanceof HTMLElement) before.focus();
  return worked;
}

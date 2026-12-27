/** Telegram's own dialog in the Mini App, the browser's elsewhere. */
export function confirmDialog(text: string): Promise<boolean> {
  const tg = window.Telegram?.WebApp;
  if (!tg?.showConfirm || !tg.isVersionAtLeast?.("6.2")) {
    return Promise.resolve(window.confirm(text));
  }
  return new Promise((resolve) => tg.showConfirm?.(text, resolve));
}

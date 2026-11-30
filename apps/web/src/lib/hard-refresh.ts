/**
 * Reloads the app the way Ctrl+Shift+R does: drops the offline service worker and its cached files, then loads the
 * page again from the server. The remembered data on this device is kept, so the screen fills in straight away.
 */
export async function hardRefresh(): Promise<void> {
  try {
    const regs = (await navigator.serviceWorker?.getRegistrations?.()) ?? [];
    await Promise.all(regs.map((r) => r.unregister()));
    const keys = (await window.caches?.keys?.()) ?? [];
    await Promise.all(keys.map((k) => window.caches.delete(k)));
  } catch {
    /* if this fails the plain reload below still runs */
  }
  window.location.reload();
}

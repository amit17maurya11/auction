"use client";

const KEY = "cricauction:flash";

/**
 * After a successful server action we reload the page (see lib/revalidate.ts)
 * so fresh data is always shown. The success message survives the reload via
 * sessionStorage and is shown by <FlashToast/>.
 */
export function reloadWithFlash(message?: string) {
  try {
    if (message) sessionStorage.setItem(KEY, message);
  } catch {}
  window.location.reload();
}

export function takeFlash(): string | null {
  try {
    const m = sessionStorage.getItem(KEY);
    if (m) sessionStorage.removeItem(KEY);
    return m;
  } catch {
    return null;
  }
}

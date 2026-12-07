/**
 * Server actions call `revalidatePath()` from here instead of "next/cache".
 *
 * Why: in production builds (Next 15.5), an action response that carries a
 * revalidated RSC tree for some admin pages never committed on the client —
 * the form stayed "Saving…" forever even though the data was saved. So
 * actions return only their result, and the client refreshes afterwards
 * (<ActionForm> calls router.refresh() on success; direct callers do too).
 * All app routes are dynamic (no data cache), so a client refresh always
 * renders fresh data.
 *
 * To restore Next's behaviour, re-export it instead:
 *   export { revalidatePath } from "next/cache";
 */
export function revalidatePath(path: string, type?: "layout" | "page"): void {
  void path;
  void type;
}

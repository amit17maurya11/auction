/**
 * Server actions import revalidatePath from here. It is Next's own
 * implementation (re-exported) so actions return a freshly rendered page.
 *
 * History: on Next 15.5 production builds, applying refreshed RSC trees on the
 * client could hang forever (React left the transition suspended), so this was
 * temporarily a no-op + full reload. Fixed by upgrading to Next 16.
 */
export { revalidatePath } from "next/cache";

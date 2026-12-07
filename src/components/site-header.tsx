import Link from "next/link";
import { getSession, getMyPlayer } from "@/lib/auth";
import { NotificationBell } from "./notification-bell";
import { MobileMenu } from "./mobile-menu";
import { NavLinks } from "./nav-links";
import { Logo } from "@/components/brand/logo";
import { Avatar } from "./ui/misc";
import { buttonClass } from "./ui/button";

export type NavItem = { href: string; label: string };

export async function SiteHeader() {
  let session: Awaited<ReturnType<typeof getSession>> | null = null;
  let player = null;
  try {
    session = await getSession();
    player = await getMyPlayer();
  } catch {
    // Supabase not configured yet: render a public header.
  }
  const user = session?.user ?? null;
  const profile = session?.profile ?? null;

  let teamCount = 0;
  let adminCount = 0;
  if (user && session) {
    const [{ count: tc }, { count: sc }, { count: oc }] = await Promise.all([
      session.supabase.from("team_members").select("team_id", { count: "exact", head: true }).eq("user_id", user.id),
      session.supabase.from("tournament_staff").select("tournament_id", { count: "exact", head: true }).eq("user_id", user.id),
      session.supabase.from("tournaments").select("id", { count: "exact", head: true }).eq("created_by", user.id),
    ]);
    teamCount = tc ?? 0;
    adminCount = (sc ?? 0) + (oc ?? 0);
  }
  const isOrganizer = profile?.role === "organizer" || profile?.role === "admin";

  const nav: NavItem[] = [
    { href: "/tournaments", label: "Tournaments" },
    { href: "/players", label: "Players" },
  ];
  if (user) {
    nav.push({ href: "/dashboard", label: "Dashboard" });
    nav.push({ href: player ? `/passport` : "/passport/edit?new=1", label: "My Passport" });
    if (teamCount > 0) nav.push({ href: "/teams", label: "My Teams" });
    if (teamCount > 0 || isOrganizer) nav.push({ href: "/simulator", label: "Simulator" });
    if (adminCount > 0 || isOrganizer) nav.push({ href: "/admin", label: "Admin" });
  }

  return (
    <header className="no-print sticky top-0 z-40 border-b border-slate-200/80 bg-white/85 backdrop-blur-md supports-[backdrop-filter]:bg-white/75">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-3 px-4 sm:gap-6 sm:px-6 lg:px-8">
        <Link href="/" className="shrink-0 rounded-lg" aria-label="CricAuction home">
          <Logo compact />
        </Link>
        <NavLinks nav={nav} />
        <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
          {user ? (
            <>
              <NotificationBell userId={user.id} />
              <Link href="/settings" className="hidden rounded-full sm:block" title="Account settings">
                <Avatar src={player?.photo_url ?? profile?.avatar_url} name={profile?.full_name || user.email || "Me"} size={36} />
              </Link>
              <form action="/auth/signout" method="post" className="hidden sm:block">
                <button className={buttonClass("ghost", "sm")}>Sign out</button>
              </form>
            </>
          ) : (
            <>
              <Link href="/login" className={buttonClass("ghost", "sm", "hidden sm:inline-flex")}>
                Sign in
              </Link>
              <Link href="/signup" className={buttonClass("primary", "sm")}>
                <span className="sm:hidden">Sign up</span>
                <span className="hidden sm:inline">Get your Passport</span>
              </Link>
            </>
          )}
          <MobileMenu nav={nav} signedIn={Boolean(user)} />
        </div>
      </div>
    </header>
  );
}

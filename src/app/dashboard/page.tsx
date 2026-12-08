import Link from "next/link";
import type { Metadata } from "next";
import { getMyPlayer, requireUser } from "@/lib/auth";
import type { NotificationRow, Registration, Team, TeamRole, Tournament } from "@/lib/types";
import { formatDate, REGISTRATION_STATUS, TOURNAMENT_STATUS, formatMoney, timeAgo } from "@/lib/format";
import { fetchCareerStatsMap } from "@/lib/queries";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { LinkButton } from "@/components/ui/button";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Avatar, EmptyState, PageHeader, StatCard } from "@/components/ui/misc";
import { RoleBadge, VerifiedBadge } from "@/components/player/role-badge";
import { cn } from "@/components/ui/cn";
import {
  ArrowRight,
  Bell,
  CalendarPlus,
  ClipboardList,
  Settings2,
  Gavel,
  IdCard,
  LayoutGrid,
  Plus,
  Search,
  ShieldCheck,
  Users,
} from "lucide-react";

export const metadata: Metadata = { title: "Dashboard" };

type RegRow = Registration & { tournaments: Pick<Tournament, "id" | "name" | "slug" | "status" | "currency"> | null };
type TeamRow = {
  role: TeamRole;
  teams: (Team & { tournaments: Pick<Tournament, "id" | "name" | "slug" | "status"> | null; squad_players: { price: number }[] | null }) | null;
};

export default async function DashboardPage() {
  const { supabase, user, profile } = await requireUser("/dashboard");
  const player = await getMyPlayer();

  // Everything in ONE parallel round trip.
  const [regsRes, teamsRes, staffRes, ownedRes, notifRes, openRes, statsMap] = await Promise.all([
    player
      ? supabase
          .from("registrations")
          .select("*, tournaments(id, name, slug, status, currency)")
          .eq("player_id", player.id)
          .order("created_at", { ascending: false })
      : Promise.resolve({ data: [] }),
    supabase
      .from("team_members")
      .select("role, teams(*, tournaments(id, name, slug, status), squad_players(price))")
      .eq("user_id", user.id),
    supabase.from("tournament_staff").select("role, tournaments(id, name, slug, status)").eq("user_id", user.id),
    supabase.from("tournaments").select("id, name, slug, status").eq("created_by", user.id),
    supabase.from("notifications").select("*").order("created_at", { ascending: false }).limit(5),
    supabase
      .from("tournaments")
      .select("id, name, slug, city, start_date, registration_fee, currency")
      .eq("status", "registration")
      .eq("registration_open", true)
      .eq("is_public", true)
      .order("start_date", { ascending: true })
      .limit(6),
    player ? fetchCareerStatsMap(supabase, [player.id]) : Promise.resolve(null),
  ]);

  const registrations = (regsRes.data as RegRow[]) ?? [];
  const teams = ((teamsRes.data as unknown as TeamRow[]) ?? []).filter((t) => t.teams);
  type AdminT = Pick<Tournament, "id" | "name" | "slug" | "status">;
  const adminMap = new Map<string, { t: AdminT; role: string }>();
  ((ownedRes.data as AdminT[]) ?? []).forEach((t) => adminMap.set(t.id, { t, role: "Organiser" }));
  ((staffRes.data as unknown as { role: string; tournaments: AdminT | null }[]) ?? []).forEach((s) => {
    if (s.tournaments && !adminMap.has(s.tournaments.id))
      adminMap.set(s.tournaments.id, { t: s.tournaments, role: s.role === "admin" ? "Admin" : "Scorer" });
  });
  const adminTournaments = [...adminMap.values()];
  const notifications = (notifRes.data as NotificationRow[]) ?? [];
  const registeredIds = new Set(registrations.filter((r) => r.status !== "withdrawn").map((r) => r.tournament_id));
  const openTournaments = ((openRes.data as Tournament[]) ?? []).filter((t) => !registeredIds.has(t.id));
  const stats = player ? statsMap?.get(player.id) : undefined;
  const isOrganizer = profile.role === "organizer" || profile.role === "admin";

  const remaining = new Map<string, number>(
    teams.map(({ teams: t }) => [t!.id, Number(t!.budget) - (t!.squad_players ?? []).reduce((sum, sp) => sum + Number(sp.price), 0)]),
  );

  return (
    <div>
      <PageHeader
        eyebrow="Dashboard"
        title={`Hi ${profile.full_name.split(" ")[0] || "there"}`}
        description="Everything about your cricket — passport, registrations, teams and tournaments — in one place."
        actions={
          isOrganizer ? (
            <LinkButton href="/admin/tournaments/new" variant="secondary">
              <Plus aria-hidden /> New tournament
            </LinkButton>
          ) : undefined
        }
      />

      <nav className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4" aria-label="Quick actions">
        {[
          { href: player ? "/passport" : "/passport/edit?new=1", label: player ? "My Passport" : "Create passport", icon: IdCard },
          { href: "/tournaments", label: "Find tournaments", icon: Search },
          { href: "/notifications", label: "Notifications", icon: Bell },
          teams.length > 0
            ? { href: "/teams", label: "My teams", icon: Users }
            : adminTournaments.length > 0 || isOrganizer
              ? { href: "/admin", label: "Admin", icon: LayoutGrid }
              : { href: "/players", label: "Players", icon: Users },
        ].map((q) => (
          <Link
            key={q.href}
            href={q.href}
            className="group flex min-h-14 items-center gap-3 rounded-2xl border border-slate-200/80 bg-white px-4 py-3 shadow-card transition-[border-color,box-shadow] hover:border-brand-300 hover:shadow-raised"
          >
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700 transition-colors group-hover:bg-brand-700 group-hover:text-white">
              <q.icon className="size-[18px]" aria-hidden />
            </span>
            <span className="text-sm font-semibold text-slate-800">{q.label}</span>
          </Link>
        ))}
      </nav>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {player ? (
            <Card className="overflow-hidden border-0">
              <CardBody className="surface-stadium relative flex flex-col gap-5 text-white sm:flex-row sm:items-center">
                <Avatar src={player.photo_url} name={player.full_name} size={76} className="ring-4 ring-white/15" />
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-brand-300">
                    <ShieldCheck className="size-3.5" aria-hidden /> Player Passport
                  </p>
                  <h2 className="mt-1 font-display text-3xl font-bold uppercase leading-none tracking-wide">{player.full_name}</h2>
                  <p className="mt-1.5 font-mono text-sm text-slate-300">{player.player_code}</p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <RoleBadge role={player.playing_role} />
                    <VerifiedBadge verified={player.is_verified} />
                    {!player.is_public && <Badge tone="dark">Hidden from public</Badge>}
                  </div>
                </div>
                <div className="flex flex-wrap gap-2 sm:flex-col">
                  <LinkButton href="/passport" size="sm" variant="light">
                    View passport
                  </LinkButton>
                  <LinkButton href={`/players/${player.player_code}`} size="sm" variant="ghost" className="text-white hover:bg-white/10 hover:text-white">
                    Public profile <ArrowRight aria-hidden />
                  </LinkButton>
                </div>
              </CardBody>
              <div className="grid grid-cols-2 gap-px bg-slate-100 sm:grid-cols-4">
                {[
                  ["Matches", stats?.matches ?? 0],
                  ["Runs", stats?.runs ?? 0],
                  ["Wickets", stats?.wickets ?? 0],
                  ["POTM", stats?.player_of_match_awards ?? 0],
                ].map(([label, value]) => (
                  <Link key={label} href="/passport/stats" className="bg-white px-4 py-3.5 text-center transition-colors hover:bg-slate-50">
                    <div className="font-display text-2xl font-bold tabular-nums text-slate-900">{value}</div>
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{label}</div>
                  </Link>
                ))}
              </div>
            </Card>
          ) : (
            <EmptyState
              icon={<IdCard />}
              title="Create your Player Passport"
              description="Your passport gives you a permanent Player ID, a public profile with QR code, and one-click registration for every tournament."
              action={<LinkButton href="/passport/edit?new=1">Create passport</LinkButton>}
            />
          )}

          <Card>
            <CardHeader icon={<ClipboardList />} title="My registrations" description="Status of your tournament entries." />
            {registrations.length === 0 ? (
              <CardBody className="text-sm text-slate-500">
                You haven&apos;t registered for a tournament yet.{" "}
                <Link href="/tournaments" className="font-semibold text-brand-700 hover:underline">
                  Browse tournaments
                </Link>
              </CardBody>
            ) : (
              <ul className="divide-y divide-slate-100">
                {registrations.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 sm:px-6">
                    <div className="min-w-0">
                      <Link href={`/tournaments/${r.tournaments?.slug}`} className="font-semibold text-slate-900 hover:text-brand-800">
                        {r.tournaments?.name}
                      </Link>
                      <p className="text-xs text-slate-500">
                        Registered {formatDate(r.created_at)}
                        {r.base_price ? ` · Base price ${formatMoney(r.base_price, r.tournaments?.currency)}` : ""}
                      </p>
                      {r.status === "rejected" && r.rejection_reason && (
                        <p className="mt-1 text-xs text-red-600">Reason: {r.rejection_reason}</p>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusBadge status={r.status} label={REGISTRATION_STATUS[r.status]} />
                      {(r.status === "pending_payment" || r.status === "payment_submitted") && r.tournaments && (
                        <LinkButton href={`/register/${r.tournaments.slug}`} size="sm" variant="outline">
                          {r.status === "pending_payment" ? "Submit payment" : "View"}
                        </LinkButton>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {teams.length > 0 && (
            <Card>
              <CardHeader icon={<Users />} title="My teams" description="Teams you own or help manage." />
              <ul className="divide-y divide-slate-100">
                {teams.map(({ role, teams: t }) => (
                  <li key={t!.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 sm:px-6">
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-xl text-white shadow-sm" style={{ background: t!.primary_color ?? "#15803d" }} aria-hidden>
                        <Users className="size-4" />
                      </span>
                      <div className="min-w-0">
                        <Link href={`/teams/${t!.id}`} className="font-medium hover:text-brand-700">
                          {t!.name}
                        </Link>
                        <p className="text-xs text-slate-500">
                          {t!.tournaments?.name} · <span className="capitalize">{role}</span> · Purse left{" "}
                          {formatMoney(remaining.get(t!.id) ?? t!.budget)}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <LinkButton href={`/teams/${t!.id}/planner`} size="sm" variant="outline">
                        Planner
                      </LinkButton>
                      {t!.tournaments?.status === "auction" && (
                        <LinkButton href={`/teams/${t!.id}/auction`} size="sm">
                          <Gavel aria-hidden /> Auction room
                        </LinkButton>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          {adminTournaments.length > 0 && (
            <Card>
              <CardHeader
                icon={<Settings2 />}
                title="Tournaments I manage"
                action={
                  <LinkButton href="/admin" size="sm" variant="ghost">
                    Admin <ArrowRight aria-hidden />
                  </LinkButton>
                }
              />
              <ul className="divide-y divide-slate-100">
                {adminTournaments.map(({ t, role }) => (
                  <li key={t.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 sm:px-6">
                    <Link
                      href={role === "Scorer" ? `/admin/tournaments/${t.id}/matches` : `/admin/tournaments/${t.id}`}
                      className="font-semibold text-slate-900 hover:text-brand-800"
                    >
                      {t.name}
                    </Link>
                    <div className="flex items-center gap-2">
                      <Badge>{role}</Badge>
                      <StatusBadge status={t.status} label={TOURNAMENT_STATUS[t.status]} />
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader
              icon={<Bell />}
              title="Notifications"
              action={
                <Link href="/notifications" className="rounded-md text-sm font-semibold text-brand-700 hover:underline">
                  View all
                </Link>
              }
            />
            {notifications.length === 0 ? (
              <CardBody className="text-sm text-slate-500">No notifications yet.</CardBody>
            ) : (
              <ul className="divide-y divide-slate-100">
                {notifications.map((n) => (
                  <li key={n.id}>
                    <Link href={n.link || "/notifications"} className="flex gap-3 px-5 py-3 transition-colors hover:bg-slate-50">
                      <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", n.read_at ? "bg-transparent" : "bg-brand-600")} aria-hidden />
                      <span className="min-w-0">
                        <span className={cn("block text-sm", n.read_at ? "text-slate-700" : "font-semibold text-slate-900")}>{n.title}</span>
                        <span className="block text-xs text-slate-500">{timeAgo(n.created_at)}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card>
            <CardHeader icon={<CalendarPlus />} title="Open for registration" />
            {openTournaments.length === 0 ? (
              <CardBody className="text-sm text-slate-500">No other tournaments are accepting registrations right now.</CardBody>
            ) : (
              <ul className="divide-y divide-slate-100">
                {openTournaments.map((t) => (
                  <li key={t.id} className="px-5 py-4">
                    <Link href={`/tournaments/${t.slug}`} className="font-semibold text-slate-900 hover:text-brand-800">
                      {t.name}
                    </Link>
                    <p className="text-xs text-slate-500">
                      {t.city ?? "Venue TBA"} · Starts {formatDate(t.start_date)} · Fee{" "}
                      {t.registration_fee > 0 ? formatMoney(t.registration_fee, t.currency) : "Free"}
                    </p>
                    <LinkButton href={`/register/${t.slug}`} size="sm" className="mt-3 w-full">
                      Register with my passport
                    </LinkButton>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {(teams.length > 0 || isOrganizer) && (
            <div className="grid grid-cols-2 gap-3">
              <StatCard label="Teams" value={teams.length} icon={<Users />} />
              <StatCard label="Managing" value={adminTournaments.length} icon={<Settings2 />} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

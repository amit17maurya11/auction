import Link from "next/link";
import type { Metadata } from "next";
import { ArrowRight, BadgeCheck, CalendarDays, CheckCircle2, Clapperboard, MapPin, Plus, Trophy, UserCog } from "lucide-react";
import { requireUser } from "@/lib/auth";
import type { Tournament } from "@/lib/types";
import { formatDate, TOURNAMENT_STATUS } from "@/lib/format";
import { EmptyState, PageHeader, SectionTitle } from "@/components/ui/misc";
import { buttonClass, LinkButton } from "@/components/ui/button";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { buildSetupSteps, loadSetupStates, nextStep } from "@/components/admin/setup-state";

export const metadata: Metadata = { title: "Admin" };

export default async function AdminHome() {
  const { supabase, user, profile } = await requireUser("/admin");
  const isPlatformAdmin = profile.role === "admin";
  const canCreate = profile.role === "organizer" || isPlatformAdmin;

  const [{ data: own }, { data: staff }] = await Promise.all([
    isPlatformAdmin
      ? supabase.from("tournaments").select("*").order("created_at", { ascending: false }).limit(200)
      : supabase.from("tournaments").select("*").eq("created_by", user.id).order("created_at", { ascending: false }),
    supabase.from("tournament_staff").select("role, tournaments(*)").eq("user_id", user.id),
  ]);
  const roleBy = new Map<string, string>();
  const list = new Map<string, Tournament>();
  for (const t of (own as Tournament[]) ?? []) {
    list.set(t.id, t);
    roleBy.set(t.id, t.created_by === user.id ? "Organiser" : "Platform admin");
  }
  for (const s of (staff as unknown as { role: string; tournaments: Tournament | null }[]) ?? []) {
    if (!s.tournaments) continue;
    list.set(s.tournaments.id, s.tournaments);
    if (!roleBy.has(s.tournaments.id) || roleBy.get(s.tournaments.id) === "Platform admin") roleBy.set(s.tournaments.id, s.role === "admin" ? "Admin" : "Scorer");
  }
  const tournaments = [...list.values()];
  const [{ count: pendingVideos }, states] = await Promise.all([
    supabase.from("player_videos").select("id", { count: "exact", head: true }).eq("status", "pending"),
    loadSetupStates(tournaments.filter((t) => roleBy.get(t.id) !== "Scorer").map((t) => t.id)),
  ]);

  return (
    <div>
      <PageHeader eyebrow="Organiser" title="What do you want to do?" description="Create a tournament, or continue with one you're running. We'll show you the next step every time." />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {canCreate ? (
          <Link
            href="/admin/tournaments/new"
            className="group surface-stadium pitch-stripes relative flex min-h-44 flex-col justify-between overflow-hidden rounded-2xl p-6 text-white shadow-raised ring-1 ring-ink-900/10 transition-shadow hover:shadow-glow lg:col-span-2 sm:p-8"
          >
            <span className="flex size-12 items-center justify-center rounded-2xl bg-brand-500 text-ink-950 shadow-glow" aria-hidden>
              <Plus className="size-6" strokeWidth={2.5} />
            </span>
            <span className="mt-6 block">
              <span className="block font-display text-3xl font-bold tracking-tight sm:text-4xl">Create a tournament</span>
              <span className="mt-1 block max-w-lg text-sm leading-relaxed text-slate-300 sm:text-[15px]">
                Name, place, dates and fee — about one minute. Then share one link and players register themselves.
              </span>
            </span>
            <span className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold text-brand-300 group-hover:text-brand-200">
              Start now <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
            </span>
          </Link>
        ) : (
          <div className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-600 shadow-card lg:col-span-2">
            You can manage tournaments where an organiser added you as an admin or scorer. To create your own tournament, ask the platform admin to make your account an organiser.
          </div>
        )}
        <div className="grid gap-4">
          <Link href="/admin/moderation" className="flex items-center gap-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-card transition-[box-shadow,border-color] hover:border-brand-300 hover:shadow-raised">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-violet-50 text-violet-700" aria-hidden>
              <Clapperboard className="size-5" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-2 font-semibold text-slate-900">
                Check highlight videos {pendingVideos ? <Badge tone="amber">{pendingVideos} waiting</Badge> : null}
              </span>
              <span className="block text-sm text-slate-500">Approve players&apos; videos before others can see them.</span>
            </span>
          </Link>
          {isPlatformAdmin && (
            <Link href="/admin/players" className="flex items-center gap-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-card transition-[box-shadow,border-color] hover:border-brand-300 hover:shadow-raised">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-700" aria-hidden>
                <BadgeCheck className="size-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold text-slate-900">Verify player passports</span>
                <span className="block text-sm text-slate-500">Confirm players are who they say they are.</span>
              </span>
            </Link>
          )}
          {isPlatformAdmin && (
            <Link href="/admin/users" className="flex items-center gap-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-card transition-[box-shadow,border-color] hover:border-brand-300 hover:shadow-raised">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-violet-50 text-violet-700" aria-hidden>
                <UserCog className="size-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold text-slate-900">Users &amp; admins</span>
                <span className="block text-sm text-slate-500">Make someone admin or organiser, or delete an account.</span>
              </span>
            </Link>
          )}
        </div>
      </div>

      <SectionTitle title="Your tournaments" className="mt-10" />
      {tournaments.length === 0 ? (
        <EmptyState
          icon={<Trophy />}
          title="No tournaments yet"
          description={canCreate ? "Create your first tournament — it only takes a minute." : "Tournaments appear here when an organiser adds you as an admin or scorer."}
          action={canCreate ? <LinkButton href="/admin/tournaments/new">Create a tournament</LinkButton> : undefined}
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {tournaments.map((t) => {
            const role = roleBy.get(t.id);
            const state = states.get(t.id);
            const steps = state ? buildSetupSteps(t, state) : null;
            const next = steps ? nextStep(steps) : null;
            const done = steps ? steps.filter((s) => s.status === "done").length : 0;
            const manageHref = role === "Scorer" ? `/admin/tournaments/${t.id}/matches` : `/admin/tournaments/${t.id}`;
            return (
              <article key={t.id} className="flex flex-col rounded-2xl border border-slate-200/80 bg-white shadow-card">
                <div className="flex-1 p-5">
                  <div className="flex items-center justify-between gap-2">
                    <StatusBadge status={t.status} label={TOURNAMENT_STATUS[t.status]} />
                    <Badge tone="slate">{role}</Badge>
                  </div>
                  <h3 className="mt-3 font-display text-2xl font-bold leading-tight tracking-tight text-slate-900">
                    <Link href={manageHref} className="hover:text-brand-800">
                      {t.name}
                    </Link>
                  </h3>
                  <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-500">
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="size-3.5" aria-hidden /> {t.city || t.venue || "Venue not set"}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <CalendarDays className="size-3.5" aria-hidden /> {t.start_date ? formatDate(t.start_date) : "Dates not set"}
                    </span>
                  </p>
                  {steps && (
                    <div className="mt-4">
                      <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                        <span>Setup progress</span>
                        <span className="tabular-nums">
                          {done}/{steps.length}
                        </span>
                      </div>
                      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-100">
                        <div className="h-full rounded-full bg-brand-600" style={{ width: `${(done / steps.length) * 100}%` }} />
                      </div>
                    </div>
                  )}
                </div>
                <div className="border-t border-slate-100 p-4">
                  {role === "Scorer" ? (
                    <Link href={manageHref} className={buttonClass("primary", "md", "w-full justify-between")}>
                      <span>Next step: enter match scores</span> <ArrowRight />
                    </Link>
                  ) : next ? (
                    <Link href={next.href} className={buttonClass("primary", "md", "h-auto min-h-11 w-full justify-between whitespace-normal py-2 text-left")}>
                      <span>
                        <span className="block text-[11px] font-semibold uppercase tracking-wide text-brand-100">Next step · {next.title}</span>
                        <span className="block">{next.action}</span>
                      </span>
                      <ArrowRight />
                    </Link>
                  ) : (
                    <Link href={manageHref} className={buttonClass("outline", "md", "w-full justify-between")}>
                      <span className="inline-flex items-center gap-2">
                        <CheckCircle2 className="text-brand-600" /> All steps done — open
                      </span>
                      <ArrowRight />
                    </Link>
                  )}
                  <div className="mt-2 flex justify-between text-xs">
                    <Link href={manageHref} className="font-medium text-slate-600 hover:text-slate-900">
                      Manage tournament
                    </Link>
                    <Link href={`/tournaments/${t.slug}`} className="text-slate-500 hover:text-slate-900">
                      Public page
                    </Link>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

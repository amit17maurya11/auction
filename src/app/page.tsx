import Link from "next/link";
import {
  ArrowRight,
  BadgeCheck,
  BarChart3,
  BrainCircuit,
  ClipboardList,
  Gavel,
  IdCard,
  Medal,
  QrCode,
  Radio,
  ShieldCheck,
  Swords,
  Target,
  Trophy,
  UserPlus,
  Users,
  Wallet,
} from "lucide-react";
import { getSession } from "@/lib/auth";
import type { Player, Tournament } from "@/lib/types";
import { Avatar, EmptyState, SectionTitle } from "@/components/ui/misc";
import { LinkButton } from "@/components/ui/button";
import { RoleBadge } from "@/components/player/role-badge";
import { TournamentCard } from "@/components/tournament/tournament-card";

const FEATURES = [
  { icon: IdCard, title: "Permanent Player Passport", body: "One verified identity with a unique Player ID, QR code and shareable public profile — reused in every tournament." },
  { icon: BarChart3, title: "Verified career statistics", body: "Official scorer-entered stats roll up into average, strike rate, economy, best figures and more." },
  { icon: Medal, title: "Achievements & certificates", body: "Badges unlock automatically from verified data. Download certificates with QR verification." },
  { icon: BrainCircuit, title: "Squad planner & assistant", body: "Owners shortlist privately, plan budgets by role and get AI-assisted advice — bidding stays in their hands." },
  { icon: Target, title: "Auction simulator", body: "Practise against strategy-driven bot teams on a copy of the real pool without touching real results." },
  { icon: Radio, title: "Live auctions & scores", body: "Realtime auction boards, live match scores, leaderboards and team pages anyone can share." },
];

const JOURNEYS = [
  {
    who: "Players",
    icon: UserPlus,
    steps: ["Create your Player Passport once", "Open the organiser's link, pay & upload the screenshot", "Get approved, auctioned and build a verified career"],
  },
  {
    who: "Organisers",
    icon: ClipboardList,
    steps: ["Create the tournament & share one registration link", "Verify payments and approve players", "Run the live auction, score matches, give awards"],
  },
  {
    who: "Team owners",
    icon: Users,
    steps: ["Shortlist and compare players privately", "Plan your purse by role with the assistant", "Bid live from your phone in the auction room"],
  },
];

export default async function HomePage() {
  const { supabase, user } = await getSession();
  const [{ data: tournaments }, { data: players }] = await Promise.all([
    supabase
      .from("tournaments")
      .select("*")
      .eq("is_public", true)
      .neq("status", "draft")
      .order("start_date", { ascending: false, nullsFirst: false })
      .limit(6),
    supabase
      .from("players")
      .select("id, player_code, full_name, photo_url, city, playing_role")
      .eq("is_verified", true)
      .order("verified_at", { ascending: false })
      .limit(8),
  ]);
  const list = (tournaments as Tournament[]) ?? [];
  const featured = (players as Pick<Player, "id" | "player_code" | "full_name" | "photo_url" | "city" | "playing_role">[]) ?? [];
  const live = list.filter((t) => t.status === "auction");
  const open = list.filter((t) => t.status === "registration" && t.registration_open);

  return (
    <div className="space-y-20 sm:space-y-24">
      {/* Hero */}
      <section className="surface-stadium pitch-stripes relative -mx-4 -mt-6 overflow-hidden px-5 py-14 text-white sm:mx-0 sm:mt-0 sm:rounded-3xl sm:px-12 sm:py-20 lg:py-24">
        <div aria-hidden className="pointer-events-none absolute -right-28 -top-28 size-[26rem] rounded-full border-[36px] border-white/[0.035]" />
        <div aria-hidden className="pointer-events-none absolute -bottom-40 right-40 size-80 rounded-full border-[20px] border-white/[0.03]" />
        <div className="relative grid items-center gap-12 lg:grid-cols-[1.15fr_0.85fr]">
          <div className="animate-fade-up">
            <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold uppercase tracking-[0.16em] text-brand-300 ring-1 ring-inset ring-white/15">
              <span className="size-1.5 rounded-full bg-brand-400" aria-hidden /> Cricket tournaments · Live auctions
            </span>
            <h1 className="mt-5 font-display text-5xl font-bold uppercase leading-[0.95] tracking-tight sm:text-6xl lg:text-7xl">
              Your cricket identity.
              <span className="block text-brand-400">Verified once.</span>
              <span className="block">Used everywhere.</span>
            </h1>
            <p className="mt-6 max-w-xl text-base leading-relaxed text-slate-300 sm:text-lg">
              Register with a permanent Player Passport, get auctioned live, and build a verified career record across every tournament you play.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              {user ? (
                <LinkButton href="/dashboard" size="lg" variant="light">
                  Go to dashboard <ArrowRight />
                </LinkButton>
              ) : (
                <LinkButton href="/signup" size="lg" variant="light">
                  Create your Player Passport <ArrowRight />
                </LinkButton>
              )}
              <LinkButton href="/tournaments" size="lg" variant="ghost" className="text-white ring-1 ring-inset ring-white/25 hover:bg-white/10 hover:text-white">
                Browse tournaments
              </LinkButton>
            </div>
            <ul className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm text-slate-400">
              {["Free for players", "Works on any phone", "UPI payments"].map((x) => (
                <li key={x} className="inline-flex items-center gap-1.5">
                  <BadgeCheck className="size-4 text-brand-400" aria-hidden /> {x}
                </li>
              ))}
            </ul>
          </div>

          {/* Illustrative passport preview */}
          <div className="relative mx-auto hidden w-full max-w-sm lg:block" aria-hidden>
            <div className="absolute -inset-6 rounded-[2rem] bg-brand-500/10 blur-2xl" />
            <div className="relative rotate-[2deg] rounded-3xl bg-white/[0.06] p-1 ring-1 ring-white/15 backdrop-blur-sm">
              <div className="rounded-[1.35rem] bg-gradient-to-br from-ink-800 to-ink-950 p-6">
                <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-[0.22em] text-brand-300">
                  <span>Player Passport</span>
                  <span className="font-mono tracking-wider text-white/50">SE-2026-00001</span>
                </div>
                <div className="mt-6 flex items-center gap-4">
                  <div className="flex size-20 items-center justify-center rounded-full bg-gradient-to-br from-brand-400 to-gold-400 p-[3px]">
                    <div className="flex size-full items-center justify-center rounded-full bg-ink-900 font-display text-2xl font-bold">YOU</div>
                  </div>
                  <div>
                    <p className="font-display text-3xl font-bold uppercase leading-none">Your name</p>
                    <p className="mt-2 inline-flex items-center gap-1 rounded-full bg-brand-500/20 px-2.5 py-0.5 text-xs font-semibold text-brand-200">
                      <BadgeCheck className="size-3.5" /> Verified
                    </p>
                  </div>
                </div>
                <div className="mt-6 grid grid-cols-3 gap-2 text-center">
                  {[
                    ["Runs", "—"],
                    ["Wkts", "—"],
                    ["SR", "—"],
                  ].map(([k, v]) => (
                    <div key={k} className="rounded-xl bg-white/5 py-3 ring-1 ring-inset ring-white/10">
                      <p className="font-display text-2xl font-bold">{v}</p>
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-white/50">{k}</p>
                    </div>
                  ))}
                </div>
                <div className="mt-5 flex items-center justify-between rounded-xl bg-gold-400/10 px-4 py-3 ring-1 ring-inset ring-gold-400/25">
                  <span className="inline-flex items-center gap-2 text-sm font-semibold text-gold-300">
                    <Gavel className="size-4" /> Sold
                  </span>
                  <span className="font-display text-2xl font-bold text-gold-300">₹—</span>
                </div>
                <div className="mt-5 flex items-center gap-2 text-xs text-white/50">
                  <QrCode className="size-4" /> Scan to open the public profile
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Tournaments */}
      <section>
        <SectionTitle
          title={live.length ? "Live & upcoming tournaments" : "Tournaments"}
          action={
            <Link href="/tournaments" className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-brand-700 hover:text-brand-800">
              View all <ArrowRight className="size-4" aria-hidden />
            </Link>
          }
        />
        {open.length > 0 && (
          <p className="-mt-2 mb-5 text-sm text-slate-600">
            <span className="font-semibold text-brand-700">{open.length}</span> tournament{open.length > 1 ? "s are" : " is"} accepting registrations right now.
          </p>
        )}
        {list.length === 0 ? (
          <EmptyState
            icon={<Trophy />}
            title="No public tournaments yet"
            description="Organisers can create one from the Admin area — it will show up here once registration opens."
          />
        ) : (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {list.map((t) => (
              <TournamentCard key={t.id} t={t} />
            ))}
          </div>
        )}
      </section>

      {/* How it works */}
      <section>
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand-700">How it works</p>
          <h2 className="mt-2 font-display text-4xl font-bold tracking-tight text-slate-900">One platform for the whole league</h2>
          <p className="mt-3 text-[15px] leading-relaxed text-slate-600">From the registration link on WhatsApp to the trophy — everyone gets their own simple flow.</p>
        </div>
        <div className="mt-10 grid gap-5 md:grid-cols-3">
          {JOURNEYS.map((j) => (
            <div key={j.who} className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-card">
              <span className="flex size-11 items-center justify-center rounded-xl bg-brand-700 text-white shadow-sm" aria-hidden>
                <j.icon className="size-5" />
              </span>
              <h3 className="mt-4 font-display text-2xl font-bold text-slate-900">{j.who}</h3>
              <ol className="mt-4 space-y-3">
                {j.steps.map((s, i) => (
                  <li key={s} className="flex gap-3 text-sm leading-relaxed text-slate-600">
                    <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-brand-50 font-display text-sm font-bold text-brand-800 ring-1 ring-brand-200">
                      {i + 1}
                    </span>
                    {s}
                  </li>
                ))}
              </ol>
            </div>
          ))}
        </div>
      </section>

      {/* Features */}
      <section className="rounded-3xl bg-white px-5 py-12 shadow-card ring-1 ring-slate-200/80 sm:px-10">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand-700">Built for local cricket</p>
          <h2 className="mt-2 font-display text-4xl font-bold tracking-tight text-slate-900">Everything a professional league has</h2>
        </div>
        <div className="mt-10 grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f) => (
            <div key={f.title} className="flex gap-4">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700 ring-1 ring-inset ring-brand-100" aria-hidden>
                <f.icon className="size-5" />
              </span>
              <div>
                <h3 className="font-semibold text-slate-900">{f.title}</h3>
                <p className="mt-1 text-sm leading-relaxed text-slate-600">{f.body}</p>
              </div>
            </div>
          ))}
        </div>
        <div className="mt-10 flex flex-wrap items-center gap-x-8 gap-y-3 border-t border-slate-100 pt-6 text-sm text-slate-500">
          <span className="inline-flex items-center gap-2">
            <ShieldCheck className="size-4 text-brand-700" aria-hidden /> Private data (mobile, DOB, payments) visible only to organisers
          </span>
          <span className="inline-flex items-center gap-2">
            <Wallet className="size-4 text-brand-700" aria-hidden /> Budget rules enforced on every bid
          </span>
          <span className="inline-flex items-center gap-2">
            <Swords className="size-4 text-brand-700" aria-hidden /> Every action recorded in an audit log
          </span>
        </div>
      </section>

      {featured.length > 0 && (
        <section>
          <SectionTitle
            title="Recently verified players"
            action={
              <Link href="/players" className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-brand-700 hover:text-brand-800">
                Player directory <ArrowRight className="size-4" aria-hidden />
              </Link>
            }
          />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {featured.map((p) => (
              <Link
                key={p.id}
                href={`/players/${p.player_code}`}
                className="group flex items-center gap-3 rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-card transition-[box-shadow,border-color] hover:border-brand-300 hover:shadow-raised"
              >
                <Avatar src={p.photo_url} name={p.full_name} size={48} />
                <div className="min-w-0">
                  <p className="truncate font-semibold text-slate-900 group-hover:text-brand-800">{p.full_name}</p>
                  <p className="font-mono text-[11px] tracking-wide text-slate-500">{p.player_code}</p>
                  <div className="mt-1">
                    <RoleBadge role={p.playing_role} />
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Final CTA */}
      <section className="surface-stadium relative overflow-hidden rounded-3xl px-6 py-12 text-center text-white sm:px-12">
        <div aria-hidden className="pointer-events-none absolute -left-20 -top-20 size-64 rounded-full border-[24px] border-white/[0.04]" />
        <h2 className="font-display text-4xl font-bold uppercase tracking-tight sm:text-5xl">Ready for the next season?</h2>
        <p className="mx-auto mt-3 max-w-xl text-slate-300">Players: create your passport in two minutes. Organisers: set up a tournament and share one link.</p>
        <div className="mt-7 flex flex-col justify-center gap-3 sm:flex-row">
          <LinkButton href={user ? "/passport" : "/signup"} size="lg" variant="gold">
            {user ? "Open my passport" : "Get your Passport"} <ArrowRight />
          </LinkButton>
          <LinkButton href="/tournaments" size="lg" variant="ghost" className="text-white ring-1 ring-inset ring-white/25 hover:bg-white/10 hover:text-white">
            See tournaments
          </LinkButton>
        </div>
      </section>
    </div>
  );
}

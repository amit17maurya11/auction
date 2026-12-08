import type { SimPlayer, SimSession } from "@/lib/types";
import { PLAYING_ROLES, formatMoney } from "@/lib/format";
import { analyzeSquad, defaultRequirements, ROLES } from "@/lib/team/squad-analysis";
import type { TeamState } from "@/lib/team/simulator";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { StatCard } from "@/components/ui/misc";
import { RoleBadge } from "@/components/player/role-badge";
import { RecommendationList } from "@/components/team/analysis-panel";
import { cn } from "@/components/ui/cn";
import { Trophy } from "lucide-react";

/** Final squad report for a completed practice auction. */
export function SimReport({ session, states, players, minBase }: { session: SimSession; states: TeamState[]; players: SimPlayer[]; minBase: number }) {
  const me = states.find((s) => s.team.is_user);
  if (!me) return null;
  const analysis = analyzeSquad({
    squad: me.squad,
    budget: me.team.budget,
    remaining: me.remaining,
    minSquad: session.min_squad_size,
    maxSquad: session.max_squad_size,
    minBasePrice: minBase,
    requirements: defaultRequirements(session.min_squad_size, session.max_squad_size),
  });
  const strength = (s: TeamState) => s.squad.reduce((sum, p) => sum + Number(p.rating), 0);
  const ranked = [...states].sort((a, b) => strength(b) - strength(a));
  const myRank = ranked.findIndex((s) => s.team.id === me.team.id) + 1;
  const value = [...me.squad]
    .map((p) => ({ p, ratio: Number(p.rating) / Math.max(1, (p.sold_price ?? p.base_price) / minBase) }))
    .sort((a, b) => b.ratio - a.ratio);
  const premium = [...me.squad].sort((a, b) => (b.sold_price ?? 0) - (a.sold_price ?? 0)).slice(0, 3);
  const overpaid = me.squad.filter((p) => (p.sold_price ?? 0) > p.base_price * 3);
  const unsold = players.filter((p) => p.status === "unsold").length;

  return (
    <div className="space-y-6">
      <section className="surface-stadium pitch-stripes flex flex-wrap items-center gap-5 overflow-hidden rounded-2xl px-6 py-7 text-white shadow-raised ring-1 ring-white/10 sm:px-8">
        <span className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-gold-400 text-ink-950 shadow-sm" aria-hidden>
          <Trophy className="size-7" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand-300">Final squad report</p>
          <h2 className="mt-1 font-display text-3xl font-bold tracking-tight sm:text-4xl">{me.team.name}</h2>
        </div>
        <div className="text-right">
          <p className="font-display text-5xl font-bold leading-none tabular-nums text-gold-300">#{myRank}</p>
          <p className="mt-1 text-xs font-semibold uppercase tracking-wider text-slate-300">of {states.length} by squad strength</p>
        </div>
      </section>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <StatCard label="Players bought" value={`${me.squad.length}/${session.max_squad_size}`} hint={`Minimum ${session.min_squad_size}`} />
        <StatCard label="Spent" value={formatMoney(me.spent)} hint={`${Math.round((me.spent / me.team.budget) * 100)}% of purse`} />
        <StatCard label="Left in purse" value={formatMoney(me.remaining)} />
        <StatCard
          label="Avg rating"
          value={me.squad.length ? (strength(me) / me.squad.length).toFixed(1) : "—"}
          hint="Verified-stats based rating"
        />
        <StatCard label="Squad strength rank" value={`#${myRank} of ${states.length}`} />
        <StatCard label="Unsold players" value={unsold} />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Your final squad" />
          <ul className="divide-y divide-slate-100">
            {me.squad.length === 0 && <li className="px-5 py-4 text-sm text-slate-500">You didn&apos;t buy any players.</li>}
            {me.squad.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-2 px-5 py-2 text-sm">
                <span className="flex min-w-0 items-center gap-2">
                  <span className="truncate font-medium">{p.name}</span>
                  <RoleBadge role={p.playing_role} />
                </span>
                <span className="text-right text-xs">
                  <span className="block font-display text-base font-bold tabular-nums text-slate-900">{formatMoney(p.sold_price)}</span>
                  <span className="text-slate-500">rating {Number(p.rating).toFixed(0)}</span>
                </span>
              </li>
            ))}
          </ul>
        </Card>
        <Card>
          <CardHeader title="Squad assessment" />
          <CardBody className="space-y-4">
            <div className="grid grid-cols-4 gap-2 text-center text-xs">
              {ROLES.map((r) => {
                const g = analysis.gaps.find((x) => x.role === r)!;
                return (
                  <div key={r} className={cn("rounded-lg p-2", g.needMin > 0 ? "bg-red-50" : g.needTarget > 0 ? "bg-amber-50" : "bg-emerald-50")}>
                    <div className="font-display text-2xl font-bold leading-7 tabular-nums">{g.have}</div>
                    <div className="text-slate-600">{PLAYING_ROLES[r]}</div>
                    <div className="text-[10px] text-slate-500">target {g.target}</div>
                  </div>
                );
              })}
            </div>
            <RecommendationList analysis={analysis} />
            {value.length > 0 && (
              <div>
                <h3 className="text-sm font-semibold">Best value buys</h3>
                <p className="text-sm text-slate-600">
                  {value
                    .slice(0, 3)
                    .map((v) => `${v.p.name} (${formatMoney(v.p.sold_price)}, rating ${Number(v.p.rating).toFixed(0)})`)
                    .join(" · ")}
                </p>
              </div>
            )}
            {premium.length > 0 && (
              <div>
                <h3 className="text-sm font-semibold">Biggest spends</h3>
                <p className="text-sm text-slate-600">{premium.map((p) => `${p.name} (${formatMoney(p.sold_price)})`).join(" · ")}</p>
              </div>
            )}
            {overpaid.length > 0 && (
              <p className="text-sm text-amber-800">
                Paid more than 3× base for: {overpaid.map((p) => p.name).join(", ")}. Consider setting max bids in your real shortlist.
              </p>
            )}
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader title="All teams" description="Squad strength = sum of player ratings" />
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500">
              <tr>
                <th className="px-5 py-2 font-medium">#</th>
                <th className="px-3 py-2 font-medium">Team</th>
                <th className="px-3 py-2 text-right font-medium">Players</th>
                {ROLES.map((r) => (
                  <th key={r} className="hidden px-2 py-2 text-right font-medium sm:table-cell">
                    {PLAYING_ROLES[r].slice(0, 4)}
                  </th>
                ))}
                <th className="px-3 py-2 text-right font-medium">Spent</th>
                <th className="px-5 py-2 text-right font-medium">Strength</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {ranked.map((s, i) => (
                <tr key={s.team.id} className={cn(s.team.is_user && "bg-brand-50 font-semibold")}>
                  <td className="px-5 py-2">{i + 1}</td>
                  <td className="px-3 py-2">
                    {s.team.name}
                    {!s.team.is_user && <span className="ml-1 text-xs font-normal text-slate-400">({s.team.strategy.replace("_", " ")})</span>}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">{s.squad.length}</td>
                  {ROLES.map((r) => (
                    <td key={r} className="hidden px-2 py-2 text-right tabular-nums sm:table-cell">
                      {s.squad.filter((p) => p.playing_role === r).length}
                    </td>
                  ))}
                  <td className="px-3 py-2 text-right tabular-nums">{formatMoney(s.spent)}</td>
                  <td className="px-5 py-2 text-right tabular-nums">{strength(s).toFixed(0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

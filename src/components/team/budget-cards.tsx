import { Coins, PiggyBank, ShieldCheck, Target, Users, Wallet, ClipboardList } from "lucide-react";
import type { SquadAnalysis } from "@/lib/team/squad-analysis";
import { formatMoney } from "@/lib/format";
import { StatCard } from "@/components/ui/misc";
import { cn } from "@/components/ui/cn";

export function BudgetCards({
  analysis,
  budget,
  currency,
  minSquad,
  maxSquad,
  plannedSpend,
}: {
  analysis: SquadAnalysis;
  budget: number;
  currency: string;
  minSquad: number;
  maxSquad: number;
  plannedSpend?: number;
}) {
  const spent = budget - analysis.remaining;
  const spentPct = budget > 0 ? Math.min(100, Math.round((spent / budget) * 100)) : 0;
  const plannedPct = plannedSpend !== undefined && budget > 0 ? Math.min(100 - spentPct, Math.round((plannedSpend / budget) * 100)) : 0;
  const over = plannedSpend !== undefined && plannedSpend > analysis.remaining;
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <StatCard label="Total budget" value={formatMoney(budget, currency)} icon={<Wallet />} />
        <StatCard label="Spent" value={formatMoney(spent, currency)} icon={<Coins />} hint={`${spentPct}% of purse`} />
        <StatCard
          label="Remaining"
          value={formatMoney(analysis.remaining, currency)}
          icon={<PiggyBank />}
          hint={`Max bid now ${formatMoney(analysis.maxBidNow, currency)}`}
          className="border-brand-200 bg-brand-50/40"
        />
        <StatCard label="Squad" value={`${analysis.total}/${maxSquad}`} icon={<Users />} hint={`Minimum ${minSquad}`} />
        <StatCard label="Still required" value={analysis.slotsToMin} icon={<Target />} hint={`${analysis.slotsToMax} slots open`} />
        {plannedSpend !== undefined ? (
          <StatCard
            label="Planned spend"
            value={formatMoney(plannedSpend, currency)}
            icon={<ClipboardList />}
            hint={over ? "Over remaining purse" : `${formatMoney(analysis.remaining - plannedSpend, currency)} unallocated`}
            className={over ? "border-red-200 bg-red-50/50" : undefined}
          />
        ) : (
          <StatCard label="Reserve" value={formatMoney(analysis.reserve, currency)} icon={<ShieldCheck />} hint="Kept to fill minimum squad" />
        )}
      </div>
      <div className="rounded-2xl border border-slate-200/80 bg-white px-4 py-3 shadow-card">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs font-medium text-slate-600">
          <span>Purse usage</span>
          <span className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2.5 rounded-sm bg-slate-800" aria-hidden /> Spent
            </span>
            {plannedSpend !== undefined && (
              <span className="inline-flex items-center gap-1.5">
                <span className={cn("size-2.5 rounded-sm", over ? "bg-red-500" : "bg-gold-400")} aria-hidden /> Planned
              </span>
            )}
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2.5 rounded-sm bg-slate-200" aria-hidden /> Free
            </span>
          </span>
        </div>
        <div
          className="flex h-3 overflow-hidden rounded-full bg-slate-200"
          role="meter"
          aria-label="Purse spent"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={spentPct}
        >
          <div className="h-full bg-slate-800 transition-[width] duration-300" style={{ width: `${spentPct}%` }} />
          {plannedSpend !== undefined && (
            <div className={cn("h-full transition-[width] duration-300", over ? "bg-red-500" : "bg-gold-400")} style={{ width: `${plannedPct}%` }} />
          )}
        </div>
      </div>
    </div>
  );
}

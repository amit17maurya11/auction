import type { SquadAnalysis, RecLevel } from "@/lib/team/squad-analysis";
import { PLAYING_ROLES, formatMoney } from "@/lib/format";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { cn } from "@/components/ui/cn";
import { AlertTriangle, CheckCircle2, Lightbulb, OctagonAlert, PieChart, Sparkles, type LucideIcon } from "lucide-react";

const recStyle: Record<RecLevel, { icon: LucideIcon; cls: string; iconCls: string }> = {
  critical: { icon: OctagonAlert, cls: "border-red-200 bg-red-50 text-red-900", iconCls: "text-red-600" },
  warning: { icon: AlertTriangle, cls: "border-amber-200 bg-amber-50 text-amber-900", iconCls: "text-amber-600" },
  info: { icon: Lightbulb, cls: "border-sky-200 bg-sky-50 text-sky-900", iconCls: "text-sky-600" },
  good: { icon: CheckCircle2, cls: "border-emerald-200 bg-emerald-50 text-emerald-900", iconCls: "text-emerald-600" },
};

export function RecommendationList({ analysis }: { analysis: SquadAnalysis }) {
  return (
    <ul className="space-y-2">
      {analysis.recommendations.map((r, i) => {
        const Icon = recStyle[r.level].icon;
        return (
          <li key={i} className={cn("flex gap-2.5 rounded-xl border px-3.5 py-2.5 text-sm leading-relaxed", recStyle[r.level].cls)}>
            <Icon className={cn("mt-0.5 size-4 shrink-0", recStyle[r.level].iconCls)} aria-hidden />
            <span>{r.text}</span>
          </li>
        );
      })}
    </ul>
  );
}

export function RoleGapTable({ analysis }: { analysis: SquadAnalysis }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-[11px] uppercase tracking-wider text-slate-500">
            <th className="py-2 pr-3 font-semibold">Role</th>
            <th className="py-2 pr-3 text-right font-semibold">Have</th>
            <th className="py-2 pr-3 text-right font-semibold">Min</th>
            <th className="py-2 pr-3 text-right font-semibold">Target</th>
            <th className="py-2 font-semibold">Progress</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {analysis.gaps.map((g) => {
            const pct = g.target > 0 ? Math.min(100, Math.round((g.have / g.target) * 100)) : 100;
            return (
              <tr key={g.role}>
                <td className="py-2.5 pr-3 font-medium text-slate-800">{PLAYING_ROLES[g.role]}</td>
                <td className="py-2.5 pr-3 text-right font-display text-base font-bold tabular-nums text-slate-900">{g.have}</td>
                <td className="py-2 pr-3 text-right tabular-nums">{g.min}</td>
                <td className="py-2 pr-3 text-right tabular-nums">{g.target}</td>
                <td className="w-1/3 py-2.5">
                  <div
                    className="h-2 overflow-hidden rounded-full bg-slate-100"
                    role="meter"
                    aria-label={`${PLAYING_ROLES[g.role]}: ${g.have} of ${g.target}`}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={pct}
                  >
                    <div
                      className={cn("h-full rounded-full transition-[width] duration-300", g.needMin > 0 ? "bg-red-500" : g.needTarget > 0 ? "bg-gold-400" : "bg-brand-600")}
                      style={{ width: `${Math.max(pct, 4)}%` }}
                    />
                  </div>
                  <p className="mt-1 text-[11px] text-slate-500">{g.needMin > 0 ? `${g.needMin} below minimum` : g.needTarget > 0 ? `${g.needTarget} to target` : "Target met"}</p>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {analysis.usingDefaultTargets && (
        <p className="mt-2 text-xs text-slate-500">Using recommended default targets — customise them in the squad planner.</p>
      )}
    </div>
  );
}

export function BudgetPlan({ analysis, currency }: { analysis: SquadAnalysis; currency: string }) {
  if (analysis.budgetPlan.length === 0) {
    return <p className="text-sm text-slate-500">All role targets are met — keep the remaining purse for upgrades.</p>;
  }
  return (
    <ul className="space-y-1.5 text-sm">
      {analysis.budgetPlan.map((b) => (
        <li key={b.role} className="flex items-center justify-between gap-3 rounded-lg bg-slate-50 px-3 py-2">
          <span className="font-medium text-slate-800">
            {PLAYING_ROLES[b.role]} × {b.slots}
          </span>
          <span className="text-right tabular-nums text-slate-900">
            {formatMoney(b.suggested, currency)}{" "}
            <span className="text-xs text-slate-500">(~{formatMoney(Math.floor(b.suggested / b.slots), currency)} each)</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

export function AnalysisPanel({ analysis, currency }: { analysis: SquadAnalysis; currency: string }) {
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <Card>
        <CardHeader title="Squad balance" description="Role coverage against your targets" icon={<PieChart />} />
        <CardBody>
          <RoleGapTable analysis={analysis} />
          <div className="mt-4 grid grid-cols-3 gap-2 text-center text-xs">
            <Mini label="Pace options" value={analysis.pace} />
            <Mini label="Spin options" value={analysis.spin} />
            <Mini label="Left-handers" value={analysis.leftHanders} />
          </div>
        </CardBody>
      </Card>
      <Card>
        <CardHeader title="Recommendations" description="Based on your squad, targets and purse" icon={<Sparkles />} />
        <CardBody className="space-y-4">
          <RecommendationList analysis={analysis} />
          <div>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">Suggested budget split</h3>
            <BudgetPlan analysis={analysis} currency={currency} />
          </div>
        </CardBody>
      </Card>
    </div>
  );
}

function Mini({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl bg-slate-50 p-2.5 ring-1 ring-inset ring-slate-100">
      <div className="font-display text-2xl font-bold leading-7 tabular-nums text-slate-900">{value}</div>
      <div className="text-slate-500">{label}</div>
    </div>
  );
}

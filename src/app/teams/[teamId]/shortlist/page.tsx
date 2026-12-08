import Link from "next/link";
import type { Metadata } from "next";
import { requireTeamMember } from "@/lib/auth";
import { loadPool, loadShortlist, loadSquad } from "@/lib/team/data";
import { fetchCareerStatsMap } from "@/lib/queries";
import { playerRating } from "@/lib/team/squad-analysis";
import { fmtNum, formatMoney, timeAgo } from "@/lib/format";
import { Card } from "@/components/ui/card";
import { Avatar, EmptyState } from "@/components/ui/misc";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/form";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { Badge } from "@/components/ui/badge";
import { Button, LinkButton } from "@/components/ui/button";
import { RoleBadge, VerifiedBadge } from "@/components/player/role-badge";
import { removeFromShortlist, updateShortlist } from "../actions";
import { Columns3, Lock, Save, Star, Trash2 } from "lucide-react";

export const metadata: Metadata = { title: "Shortlist" };

const PRIORITY = { 1: { label: "High", tone: "red" as const }, 2: { label: "Medium", tone: "amber" as const }, 3: { label: "Low", tone: "slate" as const } };

export default async function ShortlistPage({ params }: { params: Promise<{ teamId: string }> }) {
  const { teamId } = await params;
  const { supabase, team, tournament } = await requireTeamMember(teamId);
  const [shortlist, pool, squad] = await Promise.all([
    loadShortlist(supabase, team.id),
    loadPool(supabase, tournament),
    loadSquad(supabase, team.id),
  ]);
  const stats = await fetchCareerStatsMap(supabase, shortlist.map((s) => s.player_id));
  const available = new Map(pool.map((p) => [p.id, p]));
  const mine = new Set(squad.map((s) => s.player.id));
  const cur = tournament.currency;

  return (
    <div className="space-y-4">
      <div className="sticky top-16 z-20 -mx-1 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white/90 px-4 py-3 shadow-card backdrop-blur-md">
        <p className="flex items-center gap-2 text-sm text-slate-600">
          <Lock className="size-4 shrink-0 text-brand-600" aria-hidden />
          Private to your team. Other teams and tournament organisers cannot see your shortlist or notes.
        </p>
        <form id="compare-form" method="get" action={`/teams/${team.id}/compare`} className="flex items-center gap-2">
          <span className="hidden text-xs text-slate-500 sm:inline">Tick up to 4 players, then</span>
          <Button type="submit" size="sm" variant="secondary" disabled={shortlist.length < 2}>
            <Columns3 aria-hidden /> Compare selected
          </Button>
        </form>
      </div>

      {shortlist.length === 0 ? (
        <EmptyState
          title="Your shortlist is empty"
          description="Browse the available player pool in the squad planner and shortlist the players you want to track."
          action={<LinkButton href={`/teams/${team.id}/planner`}>Browse player pool</LinkButton>}
          icon={<Star />}
        />
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          {shortlist.map((s) => {
            const st = stats.get(s.player_id);
            const avail = available.get(s.player_id);
            const status = mine.has(s.player_id) ? "In your squad" : avail ? null : "Sold / unavailable";
            const rating = playerRating(st, s.player.playing_role);
            return (
              <Card key={s.id} className={s.in_desired_squad ? "p-5 ring-1 ring-brand-200" : "p-5"}>
                <div className="flex items-start gap-3">
                  <label className="-m-2 flex size-11 shrink-0 items-center justify-center rounded-lg hover:bg-slate-100">
                    <input
                      type="checkbox"
                      name="ids"
                      value={s.player_id}
                      form="compare-form"
                      className="size-[18px] rounded border-slate-300 accent-brand-700"
                      aria-label={`Select ${s.player.full_name} to compare`}
                    />
                  </label>
                  <Avatar src={s.player.photo_url} name={s.player.full_name} size={48} />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link href={`/teams/${team.id}/players/${s.player_id}`} className="font-display text-xl font-bold tracking-tight text-slate-900 hover:text-brand-800">
                        {s.player.full_name}
                      </Link>
                      <Badge tone={PRIORITY[s.priority].tone}>{PRIORITY[s.priority].label} priority</Badge>
                      {s.in_desired_squad && <Badge tone="brand">Desired squad</Badge>}
                      {status && <Badge tone="slate">{status}</Badge>}
                    </div>
                    <div className="mt-1 flex flex-wrap gap-1.5">
                      <RoleBadge role={s.player.playing_role} />
                      <VerifiedBadge verified={s.player.is_verified} />
                    </div>
                    <dl className="mt-3 grid grid-cols-4 divide-x divide-slate-200/70 rounded-xl bg-slate-50 py-2 text-center ring-1 ring-inset ring-slate-100 sm:grid-cols-7">
                      {[
                        ["M", st?.matches ?? 0],
                        ["Runs", st?.runs ?? 0],
                        ["SR", fmtNum(st?.strike_rate, 1)],
                        ["Wkts", st?.wickets ?? 0],
                        ["Econ", fmtNum(st?.economy)],
                        ["Rating", rating === null ? "—" : rating.toFixed(0)],
                        ["Base", avail ? formatMoney(avail.base_price, cur) : "—"],
                      ].map(([k, v], i) => (
                        <div key={String(k)} className={i >= 4 ? "hidden sm:block" : undefined}>
                          <dt className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">{k}</dt>
                          <dd className="truncate px-1 font-display text-base font-bold tabular-nums text-slate-900">{v}</dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                </div>
                <ActionForm action={updateShortlist} className="mt-4 space-y-3 border-t border-slate-100 pt-4">
                  <input type="hidden" name="id" value={s.id} />
                  <input type="hidden" name="team_id" value={team.id} />
                  <Field label="Private notes" htmlFor={`note-${s.id}`}>
                    <Textarea id={`note-${s.id}`} name="note" defaultValue={s.note ?? ""} maxLength={2000} className="min-h-16" />
                  </Field>
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="Priority" htmlFor={`prio-${s.id}`}>
                      <Select id={`prio-${s.id}`} name="priority" defaultValue={String(s.priority)}>
                        <option value="1">High</option>
                        <option value="2">Medium</option>
                        <option value="3">Low</option>
                      </Select>
                    </Field>
                    <Field label={`Max bid (${cur})`} htmlFor={`max-${s.id}`}>
                      <Input id={`max-${s.id}`} name="max_bid" type="number" min={0} defaultValue={s.max_bid ?? ""} placeholder="No limit" />
                    </Field>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Checkbox name="in_desired_squad" defaultChecked={s.in_desired_squad} label="Include in desired squad" />
                    <SubmitButton size="sm">
                      <Save aria-hidden /> Save
                    </SubmitButton>
                  </div>
                </ActionForm>
                <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-500">
                  <span>Updated {timeAgo(s.updated_at)}</span>
                  <ActionForm action={removeFromShortlist} confirm={`Remove ${s.player.full_name} from the shortlist?`}>
                    <input type="hidden" name="id" value={s.id} />
                    <input type="hidden" name="team_id" value={team.id} />
                    <SubmitButton size="sm" variant="ghost" className="text-red-600 hover:bg-red-50 hover:text-red-700">
                      <Trash2 aria-hidden /> Remove
                    </SubmitButton>
                  </ActionForm>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}

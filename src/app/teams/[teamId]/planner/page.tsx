import Link from "next/link";
import type { Metadata } from "next";
import { requireTeamMember } from "@/lib/auth";
import { loadPool, loadTeamAnalysis, type PoolRow } from "@/lib/team/data";
import { ROLES, defaultRequirements, playerRating } from "@/lib/team/squad-analysis";
import { BATTING_STYLES, BOWLING_STYLES, PLAYING_ROLES, fmtNum, formatMoney } from "@/lib/format";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Avatar, EmptyState, Pagination, parsePage } from "@/components/ui/misc";
import { Field, Input, Options, Select } from "@/components/ui/form";
import { FilterForm } from "@/components/ui/filter-form";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { Button, LinkButton } from "@/components/ui/button";
import { RoleBadge, VerifiedBadge } from "@/components/player/role-badge";
import { BudgetCards } from "@/components/team/budget-cards";
import { AnalysisPanel } from "@/components/team/analysis-panel";
import { ShortlistButtons } from "@/components/team/shortlist-buttons";
import { resetRequirements, saveRequirements, setDesired } from "../actions";
import { ClipboardCheck, Filter, RotateCcw, Save, SearchX, SlidersHorizontal, Target, UserX, Users, UsersRound, X } from "lucide-react";
import { cn } from "@/components/ui/cn";

export const metadata: Metadata = { title: "Squad planner" };

const PAGE_SIZE = 12;
type SP = Record<string, string | undefined>;

function num(v: string | undefined) {
  if (v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function filterPool(pool: PoolRow[], sp: SP) {
  const q = sp.q?.toLowerCase();
  const minRuns = num(sp.min_runs);
  const minWkts = num(sp.min_wkts);
  const minSr = num(sp.min_sr);
  const pMin = num(sp.price_min);
  const pMax = num(sp.price_max);
  return pool.filter((p) => {
    if (q && !p.full_name.toLowerCase().includes(q) && !p.player_code.toLowerCase().includes(q)) return false;
    if (sp.role && p.playing_role !== sp.role) return false;
    if (sp.bat && p.batting_style !== sp.bat) return false;
    if (sp.bowl === "any_spin" && !/spin|orthodox/.test(p.bowling_style)) return false;
    if (sp.bowl === "any_pace" && !/fast|medium/.test(p.bowling_style)) return false;
    if (sp.bowl && !sp.bowl.startsWith("any_") && p.bowling_style !== sp.bowl) return false;
    if (sp.verified === "1" && !p.player.is_verified) return false;
    if (minRuns !== null && (p.stats?.runs ?? 0) < minRuns) return false;
    if (minWkts !== null && (p.stats?.wickets ?? 0) < minWkts) return false;
    if (minSr !== null && (p.stats?.strike_rate ?? 0) < minSr) return false;
    if (pMin !== null && p.base_price < pMin) return false;
    if (pMax !== null && p.base_price > pMax) return false;
    if (sp.perf === "experienced" && !(p.stats?.matches)) return false;
    if (sp.perf === "new" && (p.stats?.matches ?? 0) > 0) return false;
    if (sp.perf === "returning" && p.previous_tournaments === 0) return false;
    if (sp.perf === "potm" && !(p.stats?.player_of_match_awards)) return false;
    return true;
  });
}

function sortPool(pool: PoolRow[], sort: string | undefined) {
  const rating = (p: PoolRow) => playerRating(p.stats, p.playing_role) ?? -1;
  const by: Record<string, (a: PoolRow, b: PoolRow) => number> = {
    rating: (a, b) => rating(b) - rating(a),
    runs: (a, b) => (b.stats?.runs ?? 0) - (a.stats?.runs ?? 0),
    wickets: (a, b) => (b.stats?.wickets ?? 0) - (a.stats?.wickets ?? 0),
    sr: (a, b) => (b.stats?.strike_rate ?? 0) - (a.stats?.strike_rate ?? 0),
    economy: (a, b) => (a.stats?.economy ?? 99) - (b.stats?.economy ?? 99),
    price_asc: (a, b) => a.base_price - b.base_price,
    price_desc: (a, b) => b.base_price - a.base_price,
    name: (a, b) => a.full_name.localeCompare(b.full_name),
  };
  return [...pool].sort(by[sort ?? "rating"] ?? by.rating!);
}

export default async function PlannerPage({
  params,
  searchParams,
}: {
  params: Promise<{ teamId: string }>;
  searchParams: Promise<SP>;
}) {
  const { teamId } = await params;
  const sp = await searchParams;
  const { supabase, team, tournament, canBid } = await requireTeamMember(teamId);
  const [{ squad, requirements, shortlist, desired, analysis }, pool] = await Promise.all([
    loadTeamAnalysis(supabase, team, tournament, { includeShortlist: true }),
    loadPool(supabase, tournament),
  ]);
  const cur = tournament.currency;
  const plannedSpend = desired.reduce((s, d) => s + (d.max_bid ?? 0), 0);
  const shortMap = new Map(shortlist.map((s) => [s.player_id, s]));
  const poolById = new Map(pool.map((p) => [p.id, p]));

  const filtered = sortPool(filterPool(pool, sp), sp.sort);
  const page = parsePage(sp.page);
  const pageRows = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const reqMap = new Map(
    (requirements.length ? requirements : defaultRequirements(tournament.min_squad_size, tournament.max_squad_size)).map((r) => [
      r.playing_role,
      r,
    ]),
  );

  return (
    <div className="space-y-6">
      <BudgetCards
        analysis={analysis}
        budget={team.budget}
        currency={cur}
        minSquad={tournament.min_squad_size}
        maxSquad={tournament.max_squad_size}
        plannedSpend={plannedSpend}
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title={`Current squad (${squad.length})`} icon={<UsersRound />} />
          <CardBody>
            {squad.length === 0 ? (
              <p className="flex items-center gap-2 text-sm text-slate-500">
                <UserX className="size-4 text-slate-400" aria-hidden /> No players acquired yet.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {squad.map((s) => (
                  <li key={s.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                    <span className="flex min-w-0 items-center gap-2.5">
                      <Avatar src={s.player.photo_url} name={s.player.full_name} size={32} />
                      <span className="truncate font-medium text-slate-900">{s.player.full_name}</span>
                    </span>
                    <span className="flex items-center gap-2">
                      <span className="hidden sm:inline">
                        <RoleBadge role={s.player.playing_role} />
                      </span>
                      <span className="font-display text-base font-bold tabular-nums text-slate-900">{formatMoney(s.price, cur)}</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title={`Desired squad (${desired.length})`}
            description="Your auction targets with planned maximum bids"
            icon={<ClipboardCheck />}
            action={
              <LinkButton href={`/teams/${team.id}/shortlist`} size="sm" variant="outline">
                Edit in shortlist
              </LinkButton>
            }
          />
          <CardBody>
            {desired.length === 0 ? (
              <p className="text-sm text-slate-500">Add players from the pool below with “Desired squad”.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {desired.map((d) => {
                  const p = poolById.get(d.player_id);
                  return (
                    <li key={d.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                      <Link href={`/teams/${team.id}/players/${d.player_id}`} className="flex min-w-0 items-center gap-2.5 hover:text-brand-800">
                        <Avatar src={d.player.photo_url} name={d.player.full_name} size={32} />
                        <span className="truncate font-medium text-slate-900">{d.player.full_name}</span>
                      </Link>
                      <span className="flex items-center gap-2">
                        <span className="text-xs text-slate-500">{PLAYING_ROLES[d.player.playing_role]}</span>
                        <span className="font-display text-base font-bold tabular-nums text-slate-900" title="Planned max bid">
                          {d.max_bid ? formatMoney(d.max_bid, cur) : <span className="font-sans text-xs font-normal text-slate-400">no max</span>}
                        </span>
                        {!p && <span className="text-xs font-medium text-amber-700">(unavailable)</span>}
                        <ActionForm action={setDesired} hideMessages>
                          <input type="hidden" name="id" value={d.id} />
                          <input type="hidden" name="team_id" value={team.id} />
                          <input type="hidden" name="value" value="false" />
                          <SubmitButton size="sm" variant="ghost" className="w-9 px-0 text-slate-400 hover:text-red-600" aria-label={`Remove ${d.player.full_name} from desired squad`}>
                            <X aria-hidden />
                          </SubmitButton>
                        </ActionForm>
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader
          title="Required player roles"
          description={`Set minimum and target counts per role. Tournament squad size: ${tournament.min_squad_size}–${tournament.max_squad_size}.`}
          icon={<Target />}
          action={
            canBid && requirements.length > 0 ? (
              <ActionForm action={resetRequirements}>
                <input type="hidden" name="team_id" value={team.id} />
                <SubmitButton size="sm" variant="ghost">
                  <RotateCcw aria-hidden /> Reset to defaults
                </SubmitButton>
              </ActionForm>
            ) : undefined
          }
        />
        <CardBody>
          <ActionForm action={saveRequirements}>
            <input type="hidden" name="team_id" value={team.id} />
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {ROLES.map((role) => (
                <fieldset key={role} className="rounded-xl border border-slate-200 bg-slate-50/50 p-3.5 disabled:opacity-70" disabled={!canBid}>
                  <legend className="px-1.5 text-sm font-semibold text-slate-800">{PLAYING_ROLES[role]}</legend>
                  <div className="grid grid-cols-2 gap-2">
                    <Field label="Min" htmlFor={`min_${role}`}>
                      <Input id={`min_${role}`} name={`min_${role}`} type="number" min={0} max={30} defaultValue={reqMap.get(role)?.min_count ?? 0} />
                    </Field>
                    <Field label="Target" htmlFor={`target_${role}`}>
                      <Input id={`target_${role}`} name={`target_${role}`} type="number" min={0} max={30} defaultValue={reqMap.get(role)?.target_count ?? 0} />
                    </Field>
                  </div>
                </fieldset>
              ))}
            </div>
            {canBid ? (
              <SubmitButton className="mt-4">
                <Save aria-hidden /> Save requirements
              </SubmitButton>
            ) : (
              <p className="mt-3 text-xs text-slate-500">Only owners and managers can change requirements.</p>
            )}
          </ActionForm>
        </CardBody>
      </Card>

      <AnalysisPanel analysis={analysis} currency={cur} />

      <Card>
        <CardHeader
          title={`Available player pool (${filtered.length}${filtered.length !== pool.length ? ` of ${pool.length}` : ""})`}
          description="Approved players in this tournament who are not yet in any squad. Statistics are verified career figures."
          icon={<Users />}
        />
        <CardBody>
          <FilterForm className="space-y-3">
            <div className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3 sm:grid-cols-2 lg:grid-cols-6">
              <Field label="Search" htmlFor="q" className="lg:col-span-2">
                <Input id="q" name="q" defaultValue={sp.q} placeholder="Name or Player ID" />
              </Field>
              <Field label="Role" htmlFor="role">
                <Select id="role" name="role" defaultValue={sp.role ?? ""}>
                  <Options map={PLAYING_ROLES} includeEmpty="Any role" />
                </Select>
              </Field>
              <Field label="Batting" htmlFor="bat">
                <Select id="bat" name="bat" defaultValue={sp.bat ?? ""}>
                  <Options map={BATTING_STYLES} includeEmpty="Any" />
                </Select>
              </Field>
              <Field label="Bowling" htmlFor="bowl">
                <Select id="bowl" name="bowl" defaultValue={sp.bowl ?? ""}>
                  <option value="">Any</option>
                  <option value="any_pace">Any pace</option>
                  <option value="any_spin">Any spin</option>
                  {Object.entries(BOWLING_STYLES).map(([v, l]) => (
                    <option key={v} value={v}>
                      {l}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Sort by" htmlFor="sort">
                <Select id="sort" name="sort" defaultValue={sp.sort ?? "rating"}>
                  <option value="rating">Performance rating</option>
                  <option value="runs">Runs</option>
                  <option value="wickets">Wickets</option>
                  <option value="sr">Strike rate</option>
                  <option value="economy">Economy (best)</option>
                  <option value="price_asc">Base price ↑</option>
                  <option value="price_desc">Base price ↓</option>
                  <option value="name">Name</option>
                </Select>
              </Field>
            </div>
            <details
              className="group rounded-xl border border-slate-200 bg-white"
              open={Boolean(sp.perf || sp.min_runs || sp.min_wkts || sp.min_sr || sp.price_min || sp.price_max || sp.verified)}
            >
              <summary className="flex min-h-11 list-none items-center gap-2 px-4 text-sm font-semibold text-slate-700 [&::-webkit-details-marker]:hidden">
                <SlidersHorizontal className="size-4 text-slate-500" aria-hidden />
                Performance &amp; budget filters
                <span className="ml-auto text-xs font-normal text-slate-500 group-open:hidden">Show</span>
                <span className="ml-auto hidden text-xs font-normal text-slate-500 group-open:inline">Hide</span>
              </summary>
              <div className="grid gap-3 border-t border-slate-100 p-3 sm:grid-cols-2 lg:grid-cols-4">
                <Field label="Previous performance" htmlFor="perf" className="lg:col-span-2">
                  <Select id="perf" name="perf" defaultValue={sp.perf ?? ""}>
                    <option value="">Any</option>
                    <option value="experienced">Has verified matches</option>
                    <option value="returning">Played earlier tournaments</option>
                    <option value="potm">Player of the Match winners</option>
                    <option value="new">No verified matches yet</option>
                  </Select>
                </Field>
                <Field label="Passport" htmlFor="verified" className="lg:col-span-2">
                  <Select id="verified" name="verified" defaultValue={sp.verified ?? ""} aria-label="Passport verification">
                    <option value="">All passports</option>
                    <option value="1">Verified passports only</option>
                  </Select>
                </Field>
                <Field label="Min runs" htmlFor="min_runs">
                  <Input id="min_runs" name="min_runs" type="number" min={0} defaultValue={sp.min_runs} />
                </Field>
                <Field label="Min wickets" htmlFor="min_wkts">
                  <Input id="min_wkts" name="min_wkts" type="number" min={0} defaultValue={sp.min_wkts} />
                </Field>
                <Field label="Min strike rate" htmlFor="min_sr">
                  <Input id="min_sr" name="min_sr" type="number" min={0} defaultValue={sp.min_sr} />
                </Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label={`Base from (${cur})`} htmlFor="price_min">
                    <Input id="price_min" name="price_min" type="number" min={0} defaultValue={sp.price_min} />
                  </Field>
                  <Field label={`Base to (${cur})`} htmlFor="price_max">
                    <Input id="price_max" name="price_max" type="number" min={0} defaultValue={sp.price_max} />
                  </Field>
                </div>
              </div>
            </details>
            <div className="flex flex-wrap items-center justify-end gap-2">
              <LinkButton href={`/teams/${team.id}/planner`} size="sm" variant="ghost">
                Clear
              </LinkButton>
              <Button type="submit" size="sm">
                <Filter aria-hidden /> Apply filters
              </Button>
            </div>
          </FilterForm>
        </CardBody>
        {pool.length === 0 ? (
          <CardBody>
            <EmptyState title="No available players" description="Approved players who are not yet in a squad will appear here." icon={<Users />} />
          </CardBody>
        ) : filtered.length === 0 ? (
          <CardBody>
            <EmptyState title="No players match these filters" description="Try clearing a filter or widening the price range." icon={<SearchX />} />
          </CardBody>
        ) : (
          <div className="overflow-x-auto border-t border-slate-100">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-slate-50 text-left text-[11px] uppercase tracking-wider text-slate-500 [&_th]:font-semibold">
                <tr>
                  <th className="px-5 py-2.5 font-medium">Player</th>
                  <th className="px-3 py-2 text-right font-medium">Base</th>
                  <th className="px-3 py-2 text-right font-medium">Rating</th>
                  <th className="hidden px-3 py-2 text-right font-medium md:table-cell">M</th>
                  <th className="hidden px-3 py-2 text-right font-medium md:table-cell">Runs</th>
                  <th className="hidden px-3 py-2 text-right font-medium lg:table-cell">SR</th>
                  <th className="hidden px-3 py-2 text-right font-medium md:table-cell">Wkts</th>
                  <th className="hidden px-3 py-2 text-right font-medium lg:table-cell">Econ</th>
                  <th className="px-5 py-2 font-medium">Plan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pageRows.map((p) => {
                  const s = shortMap.get(p.id);
                  const rating = playerRating(p.stats, p.playing_role);
                  return (
                    <tr key={p.id} className="align-top transition-colors hover:bg-slate-50/60">
                      <td className="px-5 py-3">
                        <Link href={`/teams/${team.id}/players/${p.id}`} className="group/p flex items-start gap-3">
                          <Avatar src={p.player.photo_url} name={p.full_name} size={40} />
                          <span className="min-w-0">
                            <span className="block font-semibold text-slate-900 group-hover/p:text-brand-800">{p.full_name}</span>
                            <span className="mt-1 flex flex-wrap gap-1">
                              <RoleBadge role={p.playing_role} />
                              {p.player.is_verified && <VerifiedBadge verified />}
                            </span>
                            <span className="mt-1 block text-xs text-slate-500">
                              {BATTING_STYLES[p.batting_style]}
                              {p.bowling_style !== "none" && ` · ${BOWLING_STYLES[p.bowling_style]}`}
                              {p.previous_tournaments > 0 && ` · ${p.previous_tournaments} prev. tournament${p.previous_tournaments > 1 ? "s" : ""}`}
                            </span>
                          </span>
                        </Link>
                      </td>
                      <td className="px-3 py-3 text-right font-medium tabular-nums text-slate-800">{formatMoney(p.base_price, cur)}</td>
                      <td className="px-3 py-3 text-right">
                        {rating === null ? (
                          <span className="text-slate-400">—</span>
                        ) : (
                          <span
                            className={cn(
                              "inline-flex min-w-10 justify-center rounded-lg px-2 py-0.5 font-display text-base font-bold tabular-nums ring-1 ring-inset",
                              rating >= 70 ? "bg-brand-50 text-brand-800 ring-brand-200" : rating >= 45 ? "bg-gold-50 text-gold-600 ring-gold-300" : "bg-slate-50 text-slate-700 ring-slate-200",
                            )}
                          >
                            {rating.toFixed(0)}
                          </span>
                        )}
                      </td>
                      <td className="hidden px-3 py-3 text-right tabular-nums md:table-cell">{p.stats?.matches ?? 0}</td>
                      <td className="hidden px-3 py-3 text-right tabular-nums md:table-cell">{p.stats?.runs ?? 0}</td>
                      <td className="hidden px-3 py-3 text-right tabular-nums lg:table-cell">{fmtNum(p.stats?.strike_rate, 1)}</td>
                      <td className="hidden px-3 py-3 text-right tabular-nums md:table-cell">{p.stats?.wickets ?? 0}</td>
                      <td className="hidden px-3 py-3 text-right tabular-nums lg:table-cell">{fmtNum(p.stats?.economy)}</td>
                      <td className="px-5 py-3">
                        <ShortlistButtons teamId={team.id} playerId={p.id} shortlisted={Boolean(s)} desired={Boolean(s?.in_desired_squad)} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <div className="px-5 pb-5">
          <Pagination page={page} pageSize={PAGE_SIZE} total={filtered.length} basePath={`/teams/${team.id}/planner`} params={sp} />
        </div>
      </Card>
    </div>
  );
}

import { requireTournamentAdmin } from "@/lib/auth";
import { env } from "@/lib/env";
import { soldMessage, unsoldMessage, waLink } from "@/lib/whatsapp";
import { WhatsAppButton } from "@/components/admin/whatsapp-button";
import type { RegistrationDetails } from "@/lib/types";
import { getTeamPurses, getTournamentTeams } from "@/lib/admin/data";
import type { Auction, Bid } from "@/lib/types";
import { AUCTION_STATUS, formatMoney, PLAYING_ROLES } from "@/lib/format";
import {
  ArrowDown,
  ArrowUp,
  CalendarClock,
  Flag,
  Gavel,
  ListOrdered,
  ListPlus,
  Pause,
  Play,
  RotateCcw,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Alert, Avatar, StatCard } from "@/components/ui/misc";
import { cn } from "@/components/ui/cn";
import { PageIntro } from "@/components/admin/page-intro";
import { Field, Input } from "@/components/ui/form";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { RealtimeRefresh } from "@/components/tournament/realtime-refresh";
import { LiveLotPanel, type LotWithPlayer } from "@/components/tournament/live-lot";
import { closeLot, generateLots, moveLot, openLot, removeLot, saveAuctionSettings, setAuctionStatus } from "./actions";

function toLocalIST(iso: string | null) {
  if (!iso) return "";
  const d = new Date(new Date(iso).getTime() + 5.5 * 3600 * 1000);
  return d.toISOString().slice(0, 16);
}

export default async function AuctionAdmin({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, tournament: t } = await requireTournamentAdmin(id);
  const [{ data: auctionData }, teams, purses, { count: approvedCount }] = await Promise.all([
    supabase.from("auctions").select("*").eq("tournament_id", t.id).maybeSingle<Auction>(),
    getTournamentTeams(t.id),
    getTeamPurses(t.id),
    supabase.from("registrations").select("id", { count: "exact", head: true }).eq("tournament_id", t.id).eq("status", "approved"),
  ]);
  const auction = auctionData;
  const { data: lotData } = auction
    ? await supabase
        .from("auction_lots")
        .select("*, players(id, full_name, player_code, photo_url, playing_role, batting_style, bowling_style, city, is_verified)")
        .eq("auction_id", auction.id)
        .order("lot_order")
    : { data: [] };
  const lots = (lotData as unknown as LotWithPlayer[]) ?? [];
  const live = lots.find((l) => l.status === "live");
  const { data: bidData } = live ? await supabase.from("bids").select("*").eq("lot_id", live.id).order("amount", { ascending: false }).limit(30) : { data: [] };
  const teamMap = new Map(teams.map((tm) => [tm.id, tm]));
  const queued = lots.filter((l) => l.status === "queued");
  const unsold = lots.filter((l) => l.status === "unsold");
  const sold = lots
    .filter((l) => l.status === "sold")
    .sort((a, b) => new Date(b.closed_at ?? 0).getTime() - new Date(a.closed_at ?? 0).getTime());
  const closedRegIds = lots.filter((l) => l.status === "sold" || l.status === "unsold").map((l) => l.registration_id);
  const { data: mobileData } = closedRegIds.length
    ? await supabase.from("registration_details").select("registration_id, mobile").in("registration_id", closedRegIds)
    : { data: [] };
  const mobiles = new Map(((mobileData as Pick<RegistrationDetails, "registration_id" | "mobile">[]) ?? []).map((m) => [m.registration_id, m.mobile]));
  const playerLink = `${env.siteUrl}/tournaments/${t.slug}/auction`;
  const H = () => <input type="hidden" name="tournament_id" value={t.id} />;
  const status = auction?.status ?? "scheduled";
  const isLive = status === "live";

  const soldTotal = sold.reduce((sum, l) => sum + Number(l.sold_price ?? 0), 0);
  const startBlock = teams.length < 2 ? "Create at least two teams first." : lots.length === 0 ? "Add approved players to the queue first." : null;

  return (
    <div className="space-y-6">
      <PageIntro icon={<Gavel />}>
        Run the live auction here. <strong>1.</strong> Add approved players to the queue. <strong>2.</strong> Press <strong>Start auction</strong>.{" "}
        <strong>3.</strong> Press <strong>Open</strong> on a player — owners bid from their phones — then press <strong>Sold</strong> or <strong>Unsold</strong>.
      </PageIntro>

      {/* Control bar */}
      <div className="surface-stadium flex flex-wrap items-center justify-between gap-4 rounded-2xl px-5 py-4 text-white shadow-raised sm:px-6">
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-400">Auction status</span>
          <span
            className={cn(
              "inline-flex items-center gap-2 rounded-full px-3 py-1 text-sm font-semibold ring-1",
              isLive ? "bg-red-600 text-white ring-red-500 animate-pulse-ring" : status === "completed" ? "bg-white/10 text-slate-200 ring-white/20" : status === "paused" ? "bg-amber-400/15 text-amber-200 ring-amber-300/30" : "bg-white/10 text-white ring-white/20",
            )}
          >
            {isLive && <span className="size-2 rounded-full bg-white" aria-hidden />}
            {AUCTION_STATUS[status]}
          </span>
          <span className="text-slate-300 [&_*]:text-slate-300">
            <RealtimeRefresh
              channel={`admin-auction-${t.id}`}
              subscriptions={[
                { table: "auction_lots", filter: `tournament_id=eq.${t.id}` },
                { table: "bids", filter: `tournament_id=eq.${t.id}` },
                { table: "auctions", filter: `tournament_id=eq.${t.id}` },
              ]}
            />
          </span>
        </div>
        <div className="flex flex-wrap gap-2">
          {status !== "completed" && !isLive && (
            <ActionForm action={setAuctionStatus} confirm="Start the auction now? Players and owners will be notified." hideMessages>
              <H />
              <input type="hidden" name="status" value="live" />
              <SubmitButton size="lg" disabled={Boolean(startBlock)} title={startBlock ?? undefined} className="bg-gold-400 text-ink-950 shadow-none hover:bg-gold-300 active:bg-gold-500 disabled:bg-gold-400/40">
                <Play aria-hidden /> {status === "paused" ? "Resume auction" : "Start auction"}
              </SubmitButton>
            </ActionForm>
          )}
          {isLive && (
            <ActionForm action={setAuctionStatus} hideMessages>
              <H />
              <input type="hidden" name="status" value="paused" />
              <SubmitButton size="lg" className="bg-white text-slate-900 shadow-none hover:bg-brand-50 active:bg-brand-100">
                <Pause aria-hidden /> Pause
              </SubmitButton>
            </ActionForm>
          )}
          {(isLive || status === "paused") && (
            <ActionForm action={setAuctionStatus} confirm="Complete the auction? Remaining queued players will not be auctioned.">
              <H />
              <input type="hidden" name="status" value="completed" />
              <SubmitButton variant="outline" size="lg" disabled={Boolean(live)} className="border-white/30 bg-transparent text-white hover:bg-white/10 disabled:text-slate-500">
                <Flag aria-hidden /> Complete auction
              </SubmitButton>
            </ActionForm>
          )}
        </div>
      </div>

      {startBlock && status !== "completed" && <Alert tone="warning">{startBlock}</Alert>}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard icon={<Users />} label="Approved players" value={approvedCount ?? 0} />
        <StatCard icon={<ListOrdered />} label="In queue" value={queued.length} />
        <StatCard icon={<Gavel />} label="Sold" value={sold.length} hint={`${formatMoney(soldTotal, t.currency)} spent`} />
        <StatCard icon={<RotateCcw />} label="Unsold" value={unsold.length} />
      </div>

      {live && auction ? (
        <LiveLotPanel lot={live} bids={(bidData as Bid[]) ?? []} teams={teamMap} currency={t.currency} increment={auction.bid_increment}>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-slate-600">
              {live.current_team_id ? (
                <>
                  Highest bid: <strong className="text-slate-900">{teamMap.get(live.current_team_id)?.name}</strong> ·{" "}
                  <strong className="tabular-nums text-slate-900">{formatMoney(live.current_bid, t.currency)}</strong>
                </>
              ) : (
                "Waiting for bids. If nobody bids, mark the player unsold."
              )}
            </p>
            <div className="grid grid-cols-2 gap-3 sm:flex">
              <ActionForm
                action={closeLot}
                confirm={live.current_team_id ? `Sell to ${teamMap.get(live.current_team_id)?.name} for ${formatMoney(live.current_bid, t.currency)}?` : undefined}
              >
                <H />
                <input type="hidden" name="lot_id" value={live.id} />
                <input type="hidden" name="result" value="sold" />
                <SubmitButton size="lg" disabled={!live.current_team_id} className="w-full min-w-36">
                  <Gavel aria-hidden /> Sold
                </SubmitButton>
              </ActionForm>
              <ActionForm action={closeLot} confirm="Mark this player unsold?">
                <H />
                <input type="hidden" name="lot_id" value={live.id} />
                <input type="hidden" name="result" value="unsold" />
                <SubmitButton size="lg" variant="outline" className="w-full min-w-36">
                  Unsold
                </SubmitButton>
              </ActionForm>
            </div>
          </div>
        </LiveLotPanel>
      ) : (
        isLive && (
          <div className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-brand-300 bg-brand-50/50 px-6 py-10 text-center">
            <Gavel className="size-8 text-brand-700" aria-hidden />
            <p className="mt-3 font-display text-2xl font-bold text-slate-900">Ready for the next player</p>
            <p className="mt-1 text-sm text-slate-600">Press <strong>Open</strong> on a player in the queue below to put them on the block.</p>
          </div>
        )
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader
              icon={<ListOrdered />}
              title={`Queue (${queued.length})`}
              description="Players wait here in order. Use the arrows to change the order."
              action={
                status !== "completed" && (
                  <ActionForm action={generateLots}>
                    <H />
                    <SubmitButton size="sm" variant={queued.length === 0 ? "primary" : "outline"}>
                      <ListPlus aria-hidden /> Add approved players
                    </SubmitButton>
                  </ActionForm>
                )
              }
            />
            {queued.length === 0 ? (
              <CardBody>
                <p className="text-sm text-slate-500">
                  The queue is empty. Approve players in the <strong>Players</strong> tab, then press <strong>Add approved players</strong>.
                </p>
              </CardBody>
            ) : (
              <ol className="max-h-[36rem] divide-y divide-slate-100 overflow-y-auto">
                {queued.map((l, i) => (
                  <li key={l.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5 sm:px-5">
                    <span className="w-9 shrink-0 font-display text-lg font-bold tabular-nums text-slate-400">#{l.lot_order}</span>
                    <Avatar src={l.players.photo_url} name={l.players.full_name} size={36} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-slate-900">{l.players.full_name}</span>
                      <span className="block text-xs text-slate-500">
                        {PLAYING_ROLES[l.players.playing_role]} · base {formatMoney(l.base_price, t.currency)}
                      </span>
                    </span>
                    <span className="flex items-center gap-1">
                      <ActionForm action={moveLot} hideMessages>
                        <H />
                        <input type="hidden" name="lot_id" value={l.id} />
                        <input type="hidden" name="dir" value="up" />
                        <SubmitButton size="sm" variant="ghost" disabled={i === 0} aria-label={`Move ${l.players.full_name} up`} className="w-9 px-0">
                          <ArrowUp aria-hidden />
                        </SubmitButton>
                      </ActionForm>
                      <ActionForm action={moveLot} hideMessages>
                        <H />
                        <input type="hidden" name="lot_id" value={l.id} />
                        <input type="hidden" name="dir" value="down" />
                        <SubmitButton size="sm" variant="ghost" disabled={i === queued.length - 1} aria-label={`Move ${l.players.full_name} down`} className="w-9 px-0">
                          <ArrowDown aria-hidden />
                        </SubmitButton>
                      </ActionForm>
                      <ActionForm action={removeLot} confirm="Remove from the auction queue?" hideMessages>
                        <H />
                        <input type="hidden" name="lot_id" value={l.id} />
                        <SubmitButton size="sm" variant="ghost" className="w-9 px-0 text-slate-400 hover:text-red-600" aria-label={`Remove ${l.players.full_name} from the queue`}>
                          <X aria-hidden />
                        </SubmitButton>
                      </ActionForm>
                      <ActionForm action={openLot}>
                        <H />
                        <input type="hidden" name="lot_id" value={l.id} />
                        <SubmitButton size="sm" disabled={!isLive || Boolean(live)} title={!isLive ? "Start the auction first" : live ? "Close the current player first" : undefined}>
                          Open
                        </SubmitButton>
                      </ActionForm>
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </Card>
          {sold.length > 0 && (
            <Card>
              <CardHeader icon={<Gavel />} title={`Sold (${sold.length})`} description="Newest first. Tap WhatsApp to tell the player which team bought them." />
              <ul className="divide-y divide-slate-100">
                {sold.map((l) => {
                  const team = l.sold_to_team_id ? teamMap.get(l.sold_to_team_id) : undefined;
                  const mobile = mobiles.get(l.registration_id);
                  return (
                    <li key={l.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-5">
                      <span className="flex min-w-0 items-center gap-3">
                        <Avatar src={l.players.photo_url} name={l.players.full_name} size={32} />
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-medium text-slate-900">{l.players.full_name}</span>
                          <span className="block text-xs text-slate-500">
                            {team?.name ?? "Team"} · <strong className="text-slate-700">{formatMoney(l.sold_price ?? 0, t.currency)}</strong>
                          </span>
                        </span>
                      </span>
                      {mobile ? (
                        <WhatsAppButton
                          label="Tell player"
                          href={waLink(mobile, soldMessage(l.players.full_name, team?.name ?? "your new team", Number(l.sold_price ?? 0), t, playerLink))}
                        />
                      ) : (
                        <span className="text-xs text-slate-400">No mobile number</span>
                      )}
                    </li>
                  );
                })}
              </ul>
            </Card>
          )}
          {unsold.length > 0 && (
            <Card>
              <CardHeader icon={<RotateCcw />} title={`Unsold (${unsold.length})`} description="Re-open an unsold player for another round." />
              <ul className="divide-y divide-slate-100">
                {unsold.map((l) => (
                  <li key={l.id} className="flex items-center justify-between gap-3 px-4 py-2.5 sm:px-5">
                    <span className="flex min-w-0 items-center gap-3">
                      <Avatar src={l.players.photo_url} name={l.players.full_name} size={32} />
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium text-slate-900">{l.players.full_name}</span>
                        <span className="block text-xs text-slate-500">base {formatMoney(l.base_price, t.currency)}</span>
                      </span>
                    </span>
                    <span className="flex shrink-0 items-center gap-2">
                      {mobiles.get(l.registration_id) && (
                        <WhatsAppButton label="Tell" href={waLink(mobiles.get(l.registration_id)!, unsoldMessage(l.players.full_name, t, playerLink))} />
                      )}
                      <ActionForm action={openLot}>
                        <H />
                        <input type="hidden" name="lot_id" value={l.id} />
                        <SubmitButton size="sm" variant="outline" disabled={!isLive || Boolean(live)}>
                          Re-open
                        </SubmitButton>
                      </ActionForm>
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
        <div className="space-y-6">
          <Card>
            <CardHeader icon={<CalendarClock />} title="Date & bid rules" description="Players and owners are notified when you set the date." />
            <CardBody>
              <ActionForm action={saveAuctionSettings} className="space-y-4">
                <H />
                <Field label="Auction date & time (IST)">
                  <Input name="scheduled_at" type="datetime-local" defaultValue={toLocalIST(auction?.scheduled_at ?? null)} />
                </Field>
                <Field label="Bid increment" hint="Each new bid must be at least this much higher.">
                  <Input name="bid_increment" type="number" min={1} inputMode="numeric" defaultValue={auction?.bid_increment ?? 5000} required />
                </Field>
                <SubmitButton size="sm" disabled={status === "completed"}>
                  Save
                </SubmitButton>
              </ActionForm>
            </CardBody>
          </Card>
          <Card>
            <CardHeader icon={<Wallet />} title="Team purses" description="Money left to spend." />
            {teams.length === 0 ? (
              <CardBody className="text-sm text-slate-500">No teams yet.</CardBody>
            ) : (
              <ul className="divide-y divide-slate-100">
                {teams.map((tm) => {
                  const p = purses.get(tm.id) ?? { spent: 0, count: 0 };
                  const left = tm.budget - p.spent;
                  const pct = tm.budget > 0 ? Math.max(0, Math.min(100, (left / tm.budget) * 100)) : 0;
                  return (
                    <li key={tm.id} className="px-4 py-3 sm:px-5">
                      <div className="flex items-center justify-between gap-2 text-sm">
                        <span className="flex min-w-0 items-center gap-2">
                          <span className="size-2.5 shrink-0 rounded-full" style={{ background: tm.primary_color || "#16a34a" }} aria-hidden />
                          <span className="truncate font-medium text-slate-900">{tm.name}</span>
                          <span className="shrink-0 text-xs text-slate-500">
                            {p.count}/{t.max_squad_size}
                          </span>
                        </span>
                        <span className="font-semibold tabular-nums text-slate-900">{formatMoney(left, t.currency)}</span>
                      </div>
                      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-100">
                        <div className="h-full rounded-full bg-brand-600" style={{ width: `${pct}%` }} />
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}

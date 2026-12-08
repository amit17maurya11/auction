import Link from "next/link";
import { requireTournamentAdmin } from "@/lib/auth";
import { env } from "@/lib/env";
import { registrationMessage, waLink } from "@/lib/whatsapp";
import { WhatsAppButton } from "@/components/admin/whatsapp-button";
import { getTournamentTeams } from "@/lib/admin/data";
import type { Player, Registration, RegistrationDetails } from "@/lib/types";
import { BATTING_STYLES, BOWLING_STYLES, formatDateTime, formatMoney, PLAYING_ROLES, REGISTRATION_STATUS } from "@/lib/format";
import {
  Activity,
  ArrowRight,
  BadgeCheck,
  Cake,
  CheckCircle2,
  ChevronDown,
  Download,
  ImageOff,
  Phone,
  Search,
  Shirt,
  SlidersHorizontal,
  UserPlus,
  Users,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Alert, Avatar, EmptyState, Pagination, parsePage } from "@/components/ui/misc";
import { StatusBadge, Badge } from "@/components/ui/badge";
import { FilterForm } from "@/components/ui/filter-form";
import { Checkbox, Field, Input, Options, Select } from "@/components/ui/form";
import { Button, buttonClass } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { PageIntro } from "@/components/admin/page-intro";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { RoleBadge, VerifiedBadge } from "@/components/player/role-badge";
import { adminAddPlayer, adminDeleteEntry, adminUpdateEntry, assignToTeam, reviewRegistration } from "./actions";
import { PlayerFields } from "@/components/admin/player-fields";
import { Pencil, Trash2 } from "lucide-react";

const PAGE_SIZE = 20;
type Row = Registration & { players: Player };

export default async function RegistrationsAdmin({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const { supabase, tournament: t } = await requireTournamentAdmin(id);
  const page = parsePage(sp.page);
  const status = sp.status && sp.status in REGISTRATION_STATUS ? sp.status : "";
  const role = sp.role && sp.role in PLAYING_ROLES ? sp.role : "";
  const q = (sp.q ?? "").trim().replace(/[%,()]/g, "").slice(0, 60);

  let query = supabase
    .from("registrations")
    .select("*, players!inner(*)", { count: "exact" })
    .eq("tournament_id", t.id)
    .order("created_at", { ascending: false })
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
  if (status) query = query.eq("status", status);
  if (role) query = query.eq("players.playing_role", role);
  if (q) query = query.or(`full_name.ilike.%${q}%,player_code.ilike.%${q}%`, { referencedTable: "players" });
  const { data, count, error } = await query;
  const rows = (data as unknown as Row[]) ?? [];

  const [teams, { data: squadData }, { data: countsData }] = await Promise.all([
    getTournamentTeams(t.id),
    supabase.from("squad_players").select("player_id, team_id, price").eq("tournament_id", t.id),
    supabase.from("registrations").select("status").eq("tournament_id", t.id),
  ]);
  const squad = new Map(((squadData as { player_id: string; team_id: string; price: number }[]) ?? []).map((s) => [s.player_id, s]));
  const teamName = new Map(teams.map((tm) => [tm.id, tm.name]));
  const counts = ((countsData as { status: string }[]) ?? []).reduce<Record<string, number>>((a, r) => ((a[r.status] = (a[r.status] ?? 0) + 1), a), {});

  const detailsMap = new Map<string, RegistrationDetails>();
  if (rows.length) {
    const { data: det } = await supabase.from("registration_details").select("*").in("registration_id", rows.map((r) => r.id));
    ((det as RegistrationDetails[]) ?? []).forEach((d) => detailsMap.set(d.registration_id, d));
  }

  const proofPaths = rows.map((r) => r.payment_proof_path).filter(Boolean) as string[];
  const signed = new Map<string, string>();
  if (proofPaths.length) {
    const { data: urls } = await supabase.storage.from("payment-proofs").createSignedUrls(proofPaths, 600);
    urls?.forEach((u) => u.path && u.signedUrl && signed.set(u.path, u.signedUrl));
  }

  const total = Object.entries(counts).reduce((a, [k, n]) => (k === "withdrawn" ? a : a + n), 0);
  const chips: { key: string; label: string; n: number }[] = [
    { key: "", label: "All", n: total },
    ...Object.entries(REGISTRATION_STATUS).map(([k, label]) => ({ key: k, label, n: counts[k] ?? 0 })),
  ];
  const base = `/admin/tournaments/${t.id}/registrations`;

  return (
    <div>
      <PageIntro
        icon={<Users />}
        action={
          <a href={`${base}/export`} className={buttonClass("outline", "sm", "bg-white")}>
            <Download aria-hidden /> Download all entries (CSV)
          </a>
        }
      >
        Everyone who registers with your link appears here. <strong>1.</strong> Look at the payment screenshot and press <strong>Verify payment</strong>.{" "}
        <strong>2.</strong> Open <strong>Manage</strong> and press <strong>Approve</strong> to put the player in the auction.
      </PageIntro>

      <details className="group mb-6 overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-card">
        <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 px-4 text-sm font-semibold text-slate-900 hover:bg-slate-50 sm:px-5 [&::-webkit-details-marker]:hidden">
          <span className="inline-flex items-center gap-2">
            <UserPlus className="size-4 text-brand-700" aria-hidden /> Add a player manually
            <span className="hidden text-xs font-normal text-slate-500 sm:inline">— for someone who registered offline or paid cash</span>
          </span>
          <ChevronDown className="size-4 text-slate-500 transition-transform group-open:rotate-180" aria-hidden />
        </summary>
        <ActionForm action={adminAddPlayer} resetOnSuccess className="space-y-4 border-t border-slate-100 p-4 sm:p-5">
          <input type="hidden" name="tournament_id" value={t.id} />
          <PlayerFields idPrefix="add" basePrice={null} />
          <div className="flex flex-wrap items-end gap-3">
            <Field label="Starting status" htmlFor="add-status" className="w-full sm:w-64">
              <Select id="add-status" name="status" defaultValue="approved">
                <option value="approved">Approved (in auction pool)</option>
                <option value="payment_verified">Payment verified</option>
                <option value="payment_submitted">Payment to check</option>
              </Select>
            </Field>
            <SubmitButton pendingText="Adding…">
              <UserPlus aria-hidden /> Add player
            </SubmitButton>
          </div>
          <p className="text-xs text-slate-500">The player gets a Player ID automatically. They don&apos;t need an account on the website.</p>
        </ActionForm>
      </details>

      <nav aria-label="Filter by status" className="mb-4">
        <ul className="flex flex-wrap gap-2">
          {chips.map((c) => {
            const active = status === c.key;
            const attention = (c.key === "payment_submitted" || c.key === "payment_verified") && c.n > 0;
            return (
              <li key={c.key || "all"}>
                <Link
                  href={c.key ? `${base}?status=${c.key}` : base}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "inline-flex h-9 items-center gap-2 rounded-full border px-3.5 text-sm font-medium transition-colors",
                    active ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50",
                  )}
                >
                  {c.label}
                  <span
                    className={cn(
                      "min-w-6 rounded-full px-1.5 text-center text-xs font-semibold tabular-nums",
                      active ? "bg-white/20 text-white" : attention ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-600",
                    )}
                  >
                    {c.n}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      <FilterForm className="mb-6 grid gap-3 sm:grid-cols-[1fr_200px_180px_auto]">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
          <Input name="q" defaultValue={q} placeholder="Search name or Player ID" aria-label="Search" className="pl-9" />
        </div>
        <Select name="status" defaultValue={status} aria-label="Status">
          <Options map={REGISTRATION_STATUS} includeEmpty="All statuses" />
        </Select>
        <Select name="role" defaultValue={role} aria-label="Role">
          <Options map={PLAYING_ROLES} includeEmpty="All roles" />
        </Select>
        <Button type="submit" variant="secondary">
          Filter
        </Button>
      </FilterForm>
      {error && <Alert tone="error" className="mb-4">{error.message}</Alert>}
      {rows.length === 0 ? (
        <EmptyState
          icon={<UserPlus />}
          title={total === 0 ? "No players have registered yet" : "No players match these filters"}
          description={
            total === 0
              ? "Share your registration link (Setup tab) in WhatsApp groups. Entries appear here as soon as players submit the form."
              : "Try another status or clear the search."
          }
          action={
            total === 0 ? (
              <Link href={`/admin/tournaments/${t.id}#step-registration`} className={buttonClass("primary")}>
                Get the registration link
              </Link>
            ) : (
              <Link href={base} className={buttonClass("outline")}>
                Show all players
              </Link>
            )
          }
        />
      ) : (
        <ul className="space-y-3">
          {rows.map((r) => {
            const p = r.players;
            const inSquad = squad.get(p.id);
            const canVerify = r.status === "pending_payment" || r.status === "payment_submitted";
            const canApprove = r.status === "payment_verified" || r.status === "rejected";
            const d = detailsMap.get(r.id);
            const proof = r.payment_proof_path ? signed.get(r.payment_proof_path) : undefined;
            const hint =
              r.status === "payment_submitted"
                ? "Next: check the screenshot, then press Verify payment."
                : r.status === "pending_payment"
                  ? "Waiting for the player to pay and upload a screenshot."
                  : r.status === "payment_verified"
                    ? "Next: open Manage below and press Approve."
                    : r.status === "approved"
                      ? inSquad
                        ? null
                        : "In the auction pool."
                      : r.status === "rejected"
                        ? "Rejected — you can still approve from Manage."
                        : null;
            return (
              <li key={r.id}>
                <Card className={cn("overflow-hidden", (r.status === "payment_submitted" || r.status === "payment_verified") && "border-amber-200")}>
                  <div className="flex flex-col gap-4 p-4 sm:flex-row sm:items-start sm:p-5">
                    <div className="flex min-w-0 flex-1 gap-4">
                      <Avatar src={p.photo_url} name={p.full_name} size={64} className="ring-slate-100" />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <Link href={`/players/${p.player_code}`} className="text-base font-semibold text-slate-900 hover:text-brand-800" target="_blank">
                            {p.full_name}
                          </Link>
                          <span className="font-mono text-[11px] tracking-wide text-slate-500">{p.player_code}</span>
                          <StatusBadge status={r.status} label={REGISTRATION_STATUS[r.status]} />
                        </div>
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                          <RoleBadge role={p.playing_role} />
                          <VerifiedBadge verified={p.is_verified} />
                          {inSquad && (
                            <Badge tone="green">
                              In {teamName.get(inSquad.team_id)} · {formatMoney(inSquad.price, t.currency)}
                            </Badge>
                          )}
                        </div>
                        <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm lg:grid-cols-4">
                          <Detail icon={<Phone />} label="Mobile">
                            {d ? (
                              <a href={`tel:${d.mobile}`} className="font-medium text-brand-700 hover:underline">
                                {d.mobile}
                              </a>
                            ) : (
                              "—"
                            )}
                          </Detail>
                          <Detail icon={<Cake />} label="Age">
                            {d?.age != null ? `${d.age} years` : "—"}
                          </Detail>
                          <Detail icon={<Shirt />} label="Jersey">
                            {d ? `${d.jersey_name} · #${d.jersey_number} · ${d.jersey_size}` : "—"}
                          </Detail>
                          <Detail icon={<Activity />} label="Style">
                            {BATTING_STYLES[p.batting_style]}
                            {p.bowling_style !== "none" && `, ${BOWLING_STYLES[p.bowling_style]}`}
                          </Detail>
                        </dl>
                        <p className="mt-3 text-xs text-slate-500">
                          Registered {formatDateTime(r.created_at)} · Base {formatMoney(r.base_price ?? t.min_base_price, t.currency)}
                          {r.payment_reference && ` · UTR ${r.payment_reference}`}
                          {proof && (
                            <>
                              {" · "}
                              <a href={proof} target="_blank" rel="noopener noreferrer" className="font-medium text-brand-700 hover:underline">
                                View payment proof
                              </a>
                            </>
                          )}
                        </p>
                        {r.rejection_reason && <p className="mt-1 text-xs font-medium text-red-700">Rejected: {r.rejection_reason}</p>}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-start gap-3 sm:flex-col sm:items-end">
                      {proof ? (
                        <a href={proof} target="_blank" rel="noopener noreferrer" title="Open payment screenshot" className="group relative shrink-0">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={proof} alt="Payment screenshot" className="h-32 w-24 rounded-xl border border-slate-200 bg-slate-50 object-cover transition-opacity group-hover:opacity-85" />
                          <span className="absolute inset-x-1 bottom-1 rounded-md bg-ink-950/75 px-1 py-0.5 text-center text-[10px] font-medium text-white">Tap to open</span>
                        </a>
                      ) : (
                        Number(t.registration_fee) > 0 && (
                          <div className="flex h-32 w-24 flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-slate-300 text-center text-[11px] text-slate-400">
                            <ImageOff className="size-5" aria-hidden /> No screenshot
                          </div>
                        )
                      )}
                      {canVerify && (
                        <ActionForm action={reviewRegistration}>
                          <Hidden r={r} action="verify_payment" />
                          <SubmitButton size="md" className="w-full">
                            <BadgeCheck aria-hidden /> Verify payment
                          </SubmitButton>
                        </ActionForm>
                      )}
                      {d && r.status !== "withdrawn" && (
                        <WhatsAppButton
                          className="w-full"
                          label={r.status === "payment_verified" ? "Tell: payment verified" : r.status === "approved" ? "Tell: approved" : r.status === "rejected" ? "Tell: not approved" : "WhatsApp player"}
                          href={waLink(
                            d.mobile,
                            registrationMessage(r.status, p.full_name, t, {
                              link: `${env.siteUrl}/register/${t.slug}`,
                              basePrice: r.base_price ?? t.min_base_price,
                              reason: r.rejection_reason,
                            }),
                          )}
                        />
                      )}
                    </div>
                  </div>
                  {hint && (
                    <p className="flex items-center gap-1.5 border-t border-slate-100 bg-slate-50/70 px-4 py-2 text-xs font-medium text-slate-600 sm:px-5">
                      <ArrowRight className="size-3.5 text-brand-600" aria-hidden /> {hint}
                    </p>
                  )}
                  {(
                    <details className="group border-t border-slate-100">
                      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50 sm:px-5 [&::-webkit-details-marker]:hidden">
                        <span className="inline-flex items-center gap-2">
                          <SlidersHorizontal className="size-4 text-slate-500" aria-hidden /> Manage
                          {canApprove ? (
                            <span className="text-xs font-medium text-brand-700">— approve, edit, reject or delete</span>
                          ) : (
                            <span className="text-xs font-normal text-slate-500">— edit or delete</span>
                          )}
                        </span>
                        <ChevronDown className="size-4 text-slate-500 transition-transform group-open:rotate-180" aria-hidden />
                      </summary>
                      <div className="grid gap-4 border-t border-slate-100 bg-slate-50/50 p-4 sm:p-5 md:grid-cols-2">
                        {canApprove && (
                          <ActionForm action={reviewRegistration} className="space-y-3 rounded-xl border border-brand-200 bg-white p-4">
                            <Hidden r={r} action="approve" />
                            <p className="flex items-center gap-1.5 font-semibold text-slate-900">
                              <CheckCircle2 className="size-4 text-brand-600" aria-hidden /> Approve for the auction
                            </p>
                            <Field label="Auction base price">
                              <Input name="base_price" type="number" min={0} inputMode="numeric" defaultValue={r.base_price ?? t.min_base_price} aria-label="Base price" />
                            </Field>
                            <Checkbox name="verify_identity" defaultChecked={!p.is_verified} label="Also verify the player's identity" />
                            <SubmitButton className="w-full">Approve</SubmitButton>
                          </ActionForm>
                        )}
                        {r.status === "approved" && !inSquad && (
                          <ActionForm action={reviewRegistration} className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
                            <Hidden r={r} action="set_base_price" />
                            <p className="font-semibold text-slate-900">Auction base price</p>
                            <Input name="base_price" type="number" min={0} inputMode="numeric" defaultValue={r.base_price ?? t.min_base_price} aria-label="Base price" />
                            <SubmitButton size="sm" variant="outline">
                              Update base price
                            </SubmitButton>
                          </ActionForm>
                        )}
                        {r.status === "approved" && !inSquad && teams.length > 0 && (
                          <ActionForm
                            action={assignToTeam}
                            className="space-y-3 rounded-xl border border-slate-200 bg-white p-4"
                            confirm="Assign this player directly to the team (outside the auction)?"
                          >
                            <input type="hidden" name="registration_id" value={r.id} />
                            <input type="hidden" name="tournament_id" value={t.id} />
                            <div>
                              <p className="font-semibold text-slate-900">Direct signing</p>
                              <p className="text-xs text-slate-500">For icon / retained players — skips the auction.</p>
                            </div>
                            <Select name="team_id" required defaultValue="" aria-label="Team">
                              <option value="" disabled>
                                Choose team
                              </option>
                              {teams.map((tm) => (
                                <option key={tm.id} value={tm.id}>
                                  {tm.name}
                                </option>
                              ))}
                            </Select>
                            <Input name="price" type="number" min={0} inputMode="numeric" defaultValue={r.base_price ?? t.min_base_price} aria-label="Price" />
                            <SubmitButton size="sm" variant="outline">
                              Assign to team
                            </SubmitButton>
                          </ActionForm>
                        )}
                        {r.status !== "rejected" && !inSquad && (
                          <ActionForm action={reviewRegistration} className="space-y-3 rounded-xl border border-red-100 bg-white p-4" confirm="Reject this registration?">
                            <Hidden r={r} action="reject" />
                            <div>
                              <p className="font-semibold text-slate-900">Reject</p>
                              <p className="text-xs text-slate-500">The player sees your reason and can fix and resubmit while registration is open.</p>
                            </div>
                            <Input name="reason" placeholder="e.g. Screenshot doesn't show the amount" maxLength={500} required aria-label="Reason shown to the player" />
                            <SubmitButton size="sm" variant="danger">
                              Reject
                            </SubmitButton>
                          </ActionForm>
                        )}
                        <ActionForm action={adminUpdateEntry} className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 md:col-span-2">
                          <input type="hidden" name="registration_id" value={r.id} />
                          <input type="hidden" name="tournament_id" value={t.id} />
                          <p className="flex items-center gap-1.5 font-semibold text-slate-900">
                            <Pencil className="size-4 text-slate-500" aria-hidden /> Edit details
                          </p>
                          <PlayerFields idPrefix={`edit-${r.id.slice(0, 8)}`} player={p} details={d ?? null} basePrice={r.base_price} />
                          <SubmitButton size="sm" variant="secondary" pendingText="Saving…">
                            Save changes
                          </SubmitButton>
                        </ActionForm>
                        {!inSquad && (
                          <ActionForm
                            action={adminDeleteEntry}
                            className="space-y-3 rounded-xl border border-red-200 bg-white p-4 md:col-span-2"
                            confirm={`Delete ${p.full_name}'s entry from this tournament? Their payment screenshot and details are removed. This cannot be undone.`}
                          >
                            <input type="hidden" name="registration_id" value={r.id} />
                            <input type="hidden" name="tournament_id" value={t.id} />
                            <div>
                              <p className="flex items-center gap-1.5 font-semibold text-red-700">
                                <Trash2 className="size-4" aria-hidden /> Delete entry
                              </p>
                              <p className="text-xs text-slate-500">
                                Removes this player from the tournament (for example a rejected or duplicate entry).
                                {p.user_id ? " Their account and Player Passport stay." : " Added manually, so their passport is removed too."}
                              </p>
                            </div>
                            <SubmitButton size="sm" variant="danger" pendingText="Deleting…">
                              <Trash2 aria-hidden /> Delete entry
                            </SubmitButton>
                          </ActionForm>
                        )}
                      </div>
                    </details>
                  )}
                </Card>
              </li>
            );
          })}
        </ul>
      )}
      <Pagination page={page} pageSize={PAGE_SIZE} total={count ?? 0} basePath={base} params={{ q, status, role }} />
    </div>
  );
}

function Detail({ icon, label, children }: { icon: React.ReactNode; label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="flex items-center gap-1 text-xs text-slate-500 [&_svg]:size-3.5">
        <span aria-hidden>{icon}</span> {label}
      </dt>
      <dd className="mt-0.5 truncate font-medium text-slate-800">{children}</dd>
    </div>
  );
}

function Hidden({ r, action }: { r: Registration; action: string }) {
  return (
    <>
      <input type="hidden" name="registration_id" value={r.id} />
      <input type="hidden" name="tournament_id" value={r.tournament_id} />
      <input type="hidden" name="action" value={action} />
    </>
  );
}

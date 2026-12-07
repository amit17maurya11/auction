import "server-only";
import { cache } from "react";
import { getSession } from "@/lib/auth";
import type { AuctionStatus, RegistrationStatus, Tournament } from "@/lib/types";

/** Read-only snapshot used to drive the organiser setup checklist. */
export type SetupState = {
  regCounts: Record<RegistrationStatus, number>;
  regTotal: number;
  teams: number;
  teamsWithOwner: number;
  auctionStatus: AuctionStatus | null;
  lotsQueued: number;
  matches: number;
  matchesVerified: number;
  awards: number;
};

const EMPTY_COUNTS: Record<RegistrationStatus, number> = {
  pending_payment: 0,
  payment_submitted: 0,
  payment_verified: 0,
  approved: 0,
  rejected: 0,
  withdrawn: 0,
};

/** Loads checklist data for several tournaments with a handful of batched reads. */
export async function loadSetupStates(tournamentIds: string[]) {
  const map = new Map<string, SetupState>();
  if (tournamentIds.length === 0) return map;
  const { supabase } = await getSession();
  const [regs, teams, auctions, lots, matches, awards] = await Promise.all([
    supabase.from("registrations").select("tournament_id, status").in("tournament_id", tournamentIds).limit(20000),
    supabase.from("teams").select("tournament_id, owner_id").in("tournament_id", tournamentIds),
    supabase.from("auctions").select("tournament_id, status").in("tournament_id", tournamentIds),
    supabase.from("auction_lots").select("tournament_id").eq("status", "queued").in("tournament_id", tournamentIds).limit(20000),
    supabase.from("matches").select("tournament_id, stats_verified").in("tournament_id", tournamentIds),
    supabase.from("tournament_awards").select("tournament_id").in("tournament_id", tournamentIds),
  ]);
  const get = (id: string) => {
    let s = map.get(id);
    if (!s) {
      s = { regCounts: { ...EMPTY_COUNTS }, regTotal: 0, teams: 0, teamsWithOwner: 0, auctionStatus: null, lotsQueued: 0, matches: 0, matchesVerified: 0, awards: 0 };
      map.set(id, s);
    }
    return s;
  };
  tournamentIds.forEach(get);
  for (const r of (regs.data as { tournament_id: string; status: RegistrationStatus }[]) ?? []) {
    const s = get(r.tournament_id);
    s.regCounts[r.status] += 1;
    if (r.status !== "withdrawn") s.regTotal += 1;
  }
  for (const r of (teams.data as { tournament_id: string; owner_id: string | null }[]) ?? []) {
    const s = get(r.tournament_id);
    s.teams += 1;
    if (r.owner_id) s.teamsWithOwner += 1;
  }
  for (const r of (auctions.data as { tournament_id: string; status: AuctionStatus }[]) ?? []) get(r.tournament_id).auctionStatus = r.status;
  for (const r of (lots.data as { tournament_id: string }[]) ?? []) get(r.tournament_id).lotsQueued += 1;
  for (const r of (matches.data as { tournament_id: string; stats_verified: boolean }[]) ?? []) {
    const s = get(r.tournament_id);
    s.matches += 1;
    if (r.stats_verified) s.matchesVerified += 1;
  }
  for (const r of (awards.data as { tournament_id: string }[]) ?? []) get(r.tournament_id).awards += 1;
  return map;
}

/** Per-request cached loader for one tournament (layout + page share it). */
export const loadSetupState = cache(async (tournamentId: string) => {
  const map = await loadSetupStates([tournamentId]);
  return map.get(tournamentId)!;
});

export type StepStatus = "done" | "current" | "later";
export type SetupStep = {
  n: number;
  key: string;
  title: string;
  /** One plain sentence explaining the step in its current state. */
  explain: string;
  /** Short call to action, e.g. "Upload payment QR". */
  action: string;
  href: string;
  status: StepStatus;
};

/** Builds the 8-step organiser checklist. Only the first unfinished step is "current". */
export function buildSetupSteps(t: Tournament, s: SetupState): SetupStep[] {
  const base = `/admin/tournaments/${t.id}`;
  const fee = Number(t.registration_fee);
  const pastRegistration = t.status === "auction" || t.status === "ongoing" || t.status === "completed";
  const waiting = s.regCounts.payment_submitted + s.regCounts.pending_payment;
  const toApprove = s.regCounts.payment_verified;
  const approved = s.regCounts.approved;
  const auctionDone = s.auctionStatus === "completed" || t.status === "ongoing" || t.status === "completed";

  type RawStep = Omit<SetupStep, "status" | "n"> & { done: boolean };
  const raw: RawStep[] = [
    {
      key: "details",
      title: "Tournament details",
      explain:
        t.venue && t.start_date && t.end_date
          ? `${t.name} · ${[t.venue, t.city].filter(Boolean).join(", ")}`
          : "Add the ground/venue and the start and end dates so players know where and when.",
      action: "Add venue & dates",
      href: `${base}#details`,
      done: Boolean(t.name && t.venue && t.start_date && t.end_date),
    },
    {
      key: "payment",
      title: "Payment setup",
      explain:
        fee === 0
          ? "Registration is free. Set a fee here if players must pay."
          : t.payment_qr_url
            ? `Players pay ₹${fee.toLocaleString("en-IN")} by scanning your UPI QR code.`
            : `Fee is ₹${fee.toLocaleString("en-IN")}. Upload your UPI QR code (from GPay / PhonePe / Paytm) so players can pay.`,
      action: fee > 0 && !t.payment_qr_url ? "Upload UPI QR code" : "Review payment",
      href: `${base}#payment`,
      done: fee === 0 || Boolean(t.payment_qr_url),
    },
    {
      key: "registration",
      title: "Open registration & share the link",
      explain: pastRegistration
        ? "Registration is finished."
        : t.registration_open
          ? "Registration is open. Share the link below in your WhatsApp groups."
          : "Open registration, then send the link to players on WhatsApp.",
      action: "Open registration",
      href: `${base}#step-registration`,
      done: t.registration_open || pastRegistration,
    },
    {
      key: "players",
      title: "Check & approve players",
      explain:
        s.regTotal === 0
          ? "No players have registered yet. They appear here as soon as they submit the form."
          : `${waiting} waiting for payment check · ${toApprove} ready to approve · ${approved} approved`,
      action: waiting > 0 ? "Check payments" : toApprove > 0 ? "Approve players" : "See players",
      href: `${base}/registrations${waiting > 0 ? "?status=payment_submitted" : toApprove > 0 ? "?status=payment_verified" : ""}`,
      done: approved > 0 && waiting === 0 && toApprove === 0,
    },
    {
      key: "teams",
      title: "Create teams & add owners",
      explain:
        s.teams === 0
          ? "Create at least two teams and type each owner's email (owners must sign up first)."
          : `${s.teams} team${s.teams === 1 ? "" : "s"} · ${s.teamsWithOwner} with an owner`,
      action: s.teams === 0 ? "Create teams" : "Manage teams",
      href: `${base}/teams`,
      done: s.teamsWithOwner >= 2,
    },
    {
      key: "auction",
      title: "Run the auction",
      explain: auctionDone
        ? "The auction is complete. Squads are final."
        : s.auctionStatus === "live"
          ? "The auction is live right now."
          : s.lotsQueued > 0
            ? `${s.lotsQueued} players are in the auction queue. Set the date and start when ready.`
            : "Add approved players to the auction queue, set a date and start bidding.",
      action: s.auctionStatus === "live" ? "Go to live auction" : "Set up auction",
      href: `${base}/auction`,
      done: auctionDone,
    },
    {
      key: "matches",
      title: "Matches & scores",
      explain:
        s.matches === 0
          ? "Create the match schedule, then enter scores after each match."
          : `${s.matches} match${s.matches === 1 ? "" : "es"} · ${s.matchesVerified} with verified scores`,
      action: s.matches === 0 ? "Create fixtures" : "Enter scores",
      href: `${base}/matches`,
      done: s.matches > 0 && s.matchesVerified === s.matches && t.status === "completed",
    },
    {
      key: "awards",
      title: "Awards & certificates",
      explain: s.awards > 0 ? `${s.awards} award${s.awards === 1 ? "" : "s"} given.` : "Choose the winner, runner-up and best players. Certificates are created automatically.",
      action: "Give awards",
      href: `${base}/awards`,
      done: s.awards > 0 && t.status === "completed",
    },
  ];

  const firstOpen = raw.findIndex((r) => !r.done);
  return raw.map(({ done, ...r }, i) => ({
    ...r,
    n: i + 1,
    status: done ? "done" : i === firstOpen ? "current" : "later",
  }));
}

/** The single step an organiser should do next (or null when everything is done). */
export function nextStep(steps: SetupStep[]) {
  return steps.find((s) => s.status === "current") ?? null;
}

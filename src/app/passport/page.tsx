import Link from "next/link";
import type { Metadata } from "next";
import { requirePlayer } from "@/lib/auth";
import { fetchCurrentTeams } from "@/lib/queries";
import type { CareerStats, Registration, Tournament } from "@/lib/types";
import { REGISTRATION_STATUS, fmtNum, formatDate, formatMoney } from "@/lib/format";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Alert, EmptyState, StatCard } from "@/components/ui/misc";
import { StatusBadge } from "@/components/ui/badge";
import { LinkButton } from "@/components/ui/button";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { IdentityCard } from "@/components/passport/identity-card";
import { QrShareCard } from "@/components/passport/qr-card";
import { PassportNav } from "@/components/passport/passport-nav";
import { withdrawRegistration } from "./actions";
import { Activity, Award, ClipboardList, ExternalLink, FileBadge, PencilLine, QrCode, Target, Trophy } from "lucide-react";

export const metadata: Metadata = { title: "My Player Passport" };

type RegRow = Registration & {
  tournaments: Pick<Tournament, "id" | "name" | "slug" | "status" | "start_date" | "registration_fee" | "currency"> | null;
};

export default async function PassportPage({ searchParams }: { searchParams: Promise<{ welcome?: string }> }) {
  const { supabase, player } = await requirePlayer();
  const { welcome } = await searchParams;

  const [{ data: regs }, { data: stats }, teams, { count: achievementCount }, { count: certCount }] = await Promise.all([
    supabase
      .from("registrations")
      .select("*, tournaments(id, name, slug, status, start_date, registration_fee, currency)")
      .eq("player_id", player.id)
      .order("created_at", { ascending: false }),
    supabase.from("player_career_stats").select("*").eq("player_id", player.id).maybeSingle<CareerStats>(),
    fetchCurrentTeams(supabase, [player.id]),
    supabase.from("player_achievements").select("id", { count: "exact", head: true }).eq("player_id", player.id),
    supabase
      .from("certificates")
      .select("id", { count: "exact", head: true })
      .eq("player_id", player.id)
      .eq("revoked", false),
  ]);
  const registrations = (regs as RegRow[] | null) ?? [];

  return (
    <div className="space-y-6">
      {welcome && (
        <Alert tone="success">
          <strong>Your Player Passport is ready!</strong> Your permanent Player ID is <strong className="font-mono">{player.player_code}</strong>.
          Register for a tournament with one click — no need to re-enter your details.
        </Alert>
      )}
      <IdentityCard
        player={player}
        currentTeam={teams.get(player.id)}
        actions={
          <>
            <LinkButton href={`/players/${player.player_code}`} variant="light" size="sm">
              <ExternalLink aria-hidden /> View public profile
            </LinkButton>
            <LinkButton href="/passport/edit" variant="ghost" size="sm" className="text-white hover:bg-white/10 hover:text-white">
              <PencilLine aria-hidden /> Edit passport
            </LinkButton>
          </>
        }
      />
      <PassportNav />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <StatCard label="Matches" value={stats?.matches ?? 0} icon={<Activity />} />
        <StatCard label="Runs" value={stats?.runs ?? 0} hint={`SR ${fmtNum(stats?.strike_rate)}`} icon={<Trophy />} />
        <StatCard label="Wickets" value={stats?.wickets ?? 0} hint={`Econ ${fmtNum(stats?.economy)}`} icon={<Target />} />
        <StatCard label="Achievements" value={achievementCount ?? 0} icon={<Award />} />
        <StatCard label="Certificates" value={certCount ?? 0} icon={<FileBadge />} className="col-span-2 sm:col-span-1" />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
        <Card className="lg:col-span-2">
          <CardHeader icon={<QrCode />} title="Share your passport" description="Scan the QR code or send your link to organisers and team owners." />
          <CardBody>
            <QrShareCard playerCode={player.player_code} playerName={player.full_name} />
          </CardBody>
        </Card>

        <Card className="lg:col-span-3">
          <CardHeader
            icon={<ClipboardList />}
            title="My tournament registrations"
            description="Your verified passport is reused for every registration."
            action={
              <LinkButton href="/tournaments" size="sm" variant="outline">
                Find tournaments
              </LinkButton>
            }
          />
          <CardBody className="p-0">
            {registrations.length === 0 ? (
              <div className="p-5">
                <EmptyState
                  title="No registrations yet"
                  description="Browse open tournaments and register in one click using your passport."
                  icon={<Trophy />}
                  action={<LinkButton href="/tournaments">Browse tournaments</LinkButton>}
                />
              </div>
            ) : (
              <ul className="divide-y divide-slate-100">
                {registrations.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 transition-colors hover:bg-slate-50/70 sm:px-6">
                    <div className="min-w-0">
                      {r.tournaments ? (
                        <Link href={`/tournaments/${r.tournaments.slug}`} className="font-semibold text-slate-900 hover:text-brand-800">
                          {r.tournaments.name}
                        </Link>
                      ) : (
                        <span className="font-medium text-slate-500">Tournament unavailable</span>
                      )}
                      <p className="mt-0.5 text-xs text-slate-500">
                        Registered {formatDate(r.created_at)}
                        {r.tournaments?.start_date && ` · Starts ${formatDate(r.tournaments.start_date)}`}
                        {r.base_price != null && r.status === "approved" && ` · Base price ${formatMoney(r.base_price, r.tournaments?.currency)}`}
                      </p>
                      {r.status === "rejected" && r.rejection_reason && (
                        <p className="mt-1 text-xs text-red-600">Reason: {r.rejection_reason}</p>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge status={r.status} label={REGISTRATION_STATUS[r.status]} />
                      {(r.status === "pending_payment" || r.status === "payment_submitted") && r.tournaments && (
                        <LinkButton href={`/register/${r.tournaments.slug}`} size="sm" variant={r.status === "pending_payment" ? "primary" : "outline"}>
                          {r.status === "pending_payment" ? "Submit payment" : "Update payment"}
                        </LinkButton>
                      )}
                      {r.status === "withdrawn" && r.tournaments?.status === "registration" && (
                        <LinkButton href={`/register/${r.tournaments.slug}`} size="sm" variant="outline">
                          Re-register
                        </LinkButton>
                      )}
                      {!["withdrawn", "rejected"].includes(r.status) &&
                        r.tournaments &&
                        ["draft", "registration"].includes(r.tournaments.status) && (
                          <ActionForm action={withdrawRegistration} confirm="Withdraw from this tournament?">
                            <input type="hidden" name="registration_id" value={r.id} />
                            <SubmitButton variant="ghost" size="sm">
                              Withdraw
                            </SubmitButton>
                          </ActionForm>
                        )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
      </div>
    </div>
  );
}

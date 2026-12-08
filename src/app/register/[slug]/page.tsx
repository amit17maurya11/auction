import Link from "next/link";
import type { Metadata } from "next";
import {
  BadgeCheck,
  CalendarDays,
  Camera,
  CheckCircle2,
  Clock,
  CreditCard,
  IndianRupee,
  Lock,
  Mail,
  MapPin,
  Shirt,
  ShieldCheck,
  Trophy,
  XCircle,
} from "lucide-react";
import { getMyPlayer, getSession } from "@/lib/auth";
import { getTournamentBySlug } from "@/lib/admin/data";
import { getAuthProviders } from "@/lib/auth-providers";
import type { Registration, RegistrationDetails } from "@/lib/types";
import { formatDate, formatDateTime, formatMoney, PLAYING_ROLES, REGISTRATION_STATUS } from "@/lib/format";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Alert, Avatar } from "@/components/ui/misc";
import { StatusBadge } from "@/components/ui/badge";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { buttonClass } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { GoogleSignInButton, OrDivider } from "@/components/google-sign-in";
import { RegistrationForm } from "./registration-form";
import { RegisterStepper } from "./stepper";
import { withdrawAction } from "./actions";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const t = await getTournamentBySlug(slug);
  return {
    title: `Register · ${t.name}`,
    description: `Register for ${t.name}${t.registration_fee > 0 ? ` — fee ${formatMoney(t.registration_fee, t.currency)}` : ""}. Sign in, pay and fill in your details in 2 minutes.`,
  };
}

export default async function RegisterPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ edit?: string }>;
}) {
  const { slug } = await params;
  const { edit } = await searchParams;
  const t = await getTournamentBySlug(slug);
  const { supabase, user, profile } = await getSession();
  const open = t.status === "registration" && t.registration_open;
  const next = `/register/${t.slug}`;
  const paid = t.registration_fee > 0;

  const header = (stepper?: React.ReactNode) => (
    <div className="surface-stadium relative -mx-4 mb-6 overflow-hidden px-5 pb-6 pt-7 text-white sm:mx-0 sm:rounded-3xl sm:px-8 sm:pt-9">
      <div className="pitch-stripes absolute inset-0 opacity-70" aria-hidden />
      <div className="absolute -right-20 -top-20 size-64 rounded-full border-[24px] border-white/[0.04]" aria-hidden />
      <div className="relative">
        <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-brand-300">Player registration</p>
        <h1 className="mt-2 font-display text-[34px] font-bold uppercase leading-[0.95] tracking-wide sm:text-5xl">{t.name}</h1>
        <div className="mt-3 flex flex-col gap-1.5 text-sm text-slate-300 sm:flex-row sm:flex-wrap sm:gap-x-5">
          <span className="inline-flex items-center gap-1.5">
            <MapPin className="size-4 text-brand-400" aria-hidden />
            {[t.venue, t.city].filter(Boolean).join(", ") || "Venue to be announced"}
          </span>
          {t.start_date && (
            <span className="inline-flex items-center gap-1.5">
              <CalendarDays className="size-4 text-brand-400" aria-hidden />
              {formatDate(t.start_date)}
              {t.end_date && t.end_date !== t.start_date ? ` – ${formatDate(t.end_date)}` : ""}
            </span>
          )}
        </div>
        <div className="mt-4 flex flex-wrap gap-2 text-sm">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-gold-400 px-3 py-1 font-semibold text-ink-950">
            <IndianRupee className="size-3.5" aria-hidden />
            Fee {paid ? formatMoney(t.registration_fee, t.currency) : "Free"}
          </span>
          <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 font-medium ring-1 ring-white/15">
            <span className={cn("size-2 rounded-full", open ? "bg-brand-400" : "bg-slate-400")} aria-hidden />
            {open ? "Registration open" : "Registration closed"}
          </span>
        </div>
        {stepper && <div className="mt-6 rounded-2xl bg-white/[0.06] px-2 py-3 ring-1 ring-inset ring-white/10">{stepper}</div>}
      </div>
    </div>
  );

  // 1. Not signed in → sign in first
  if (!user) {
    const providers = await getAuthProviders();
    return (
      <div className="mx-auto max-w-xl">
        {header(<RegisterStepper current={0} paid={paid} dark />)}
        <Card className="animate-fade-up">
          <CardBody className="space-y-5">
            <div>
              <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900">Sign in to register</h2>
              <p className="mt-1 text-[15px] leading-relaxed text-slate-600">
                Sign in with your Google account so the organisers know it&apos;s really you. Then pay, upload the screenshot and fill in your details —
                it takes about 2 minutes.
              </p>
            </div>
            {providers.google ? (
              <GoogleSignInButton next={next} />
            ) : (
              <Alert tone="warning">Google sign-in is not switched on yet. Please use email sign-in below, or ask the organisers.</Alert>
            )}
            <OrDivider />
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <Link href={`/login?next=${encodeURIComponent(next)}`} className={buttonClass("outline", "md")}>
                <Mail aria-hidden /> Sign in with email
              </Link>
              <Link href={`/signup?next=${encodeURIComponent(next)}`} className={buttonClass("ghost", "md")}>
                Create account with email
              </Link>
            </div>
          </CardBody>
          <div className="rounded-b-2xl border-t border-slate-100 bg-slate-50/70 px-5 py-4 sm:px-6">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Keep these ready</p>
            <ul className="mt-3 grid gap-3 text-sm text-slate-700 sm:grid-cols-3">
              {paid && (
                <li className="flex items-center gap-2">
                  <CreditCard className="size-4 text-brand-700" aria-hidden /> Any UPI app
                </li>
              )}
              <li className="flex items-center gap-2">
                <Camera className="size-4 text-brand-700" aria-hidden /> A clear face photo
              </li>
              <li className="flex items-center gap-2">
                <Shirt className="size-4 text-brand-700" aria-hidden /> Jersey name, no. &amp; size
              </li>
            </ul>
          </div>
        </Card>
        <p className="mt-4 flex items-center justify-center gap-1.5 text-xs text-slate-500">
          <Lock className="size-3.5" aria-hidden /> Your mobile number and date of birth are only visible to the organisers.
        </p>
      </div>
    );
  }

  const player = await getMyPlayer();
  let reg: Registration | null = null;
  let details: RegistrationDetails | null = null;
  if (player) {
    const { data } = await supabase.from("registrations").select("*").eq("tournament_id", t.id).eq("player_id", player.id).maybeSingle<Registration>();
    reg = data;
    if (reg) {
      const { data: d } = await supabase.from("registration_details").select("*").eq("registration_id", reg.id).maybeSingle<RegistrationDetails>();
      details = d;
    }
  }
  let proofUrl: string | null = null;
  if (reg?.payment_proof_path) {
    const { data } = await supabase.storage.from("payment-proofs").createSignedUrl(reg.payment_proof_path, 600);
    proofUrl = data?.signedUrl ?? null;
  }

  const editable = !reg || ["pending_payment", "payment_submitted", "rejected", "withdrawn"].includes(reg.status);
  const fresh = !reg || ["pending_payment", "rejected", "withdrawn"].includes(reg.status);
  const showForm = editable && (fresh ? open || reg?.status === "pending_payment" : edit === "1");
  const stepCount = paid ? 5 : 3;

  // Timeline for the status screen
  const timeline = reg
    ? [
        { label: "Registration submitted", done: ["payment_submitted", "payment_verified", "approved"].includes(reg.status), at: reg.payment_submitted_at ?? reg.created_at },
        { label: paid ? "Payment verified by organisers" : "Checked by organisers", done: ["payment_verified", "approved"].includes(reg.status), at: reg.payment_verified_at },
        { label: "Approved for the auction", done: reg.status === "approved", at: reg.reviewed_at },
      ]
    : [];
  const hero =
    reg?.status === "approved"
      ? { icon: Trophy, tone: "bg-gold-400 text-ink-950", title: "You're in!", body: "approved" }
      : reg?.status === "payment_verified"
        ? { icon: BadgeCheck, tone: "bg-sky-100 text-sky-700", title: "Payment verified", body: "verified" }
        : reg?.status === "payment_submitted"
          ? { icon: Clock, tone: "bg-amber-100 text-amber-700", title: "Registration submitted", body: "submitted" }
          : reg?.status === "rejected"
            ? { icon: XCircle, tone: "bg-red-100 text-red-700", title: "Not approved", body: "rejected" }
            : { icon: XCircle, tone: "bg-slate-100 text-slate-600", title: "Registration withdrawn", body: "withdrawn" };

  return (
    <div className="mx-auto max-w-2xl">
      {header(showForm ? <RegisterStepper current={1} paid={paid} dark /> : reg ? <RegisterStepper current={stepCount} paid={paid} dark /> : undefined)}

      {reg && !showForm && (
        <div className="space-y-6 animate-fade-up">
          <Card className="overflow-hidden">
            <div className="flex flex-col items-center gap-3 px-5 pb-5 pt-7 text-center sm:px-8">
              <span className={cn("flex size-14 items-center justify-center rounded-2xl", hero.tone)}>
                <hero.icon className="size-7" aria-hidden />
              </span>
              <div>
                <h2 className="font-display text-3xl font-bold tracking-tight text-slate-900">{hero.title}</h2>
                <div className="mt-1 flex justify-center">
                  <StatusBadge status={reg.status} label={REGISTRATION_STATUS[reg.status]} />
                </div>
              </div>
              <div className="max-w-md text-[15px] leading-relaxed text-slate-600">
                {reg.status === "payment_submitted" && (
                  <p>
                    Submitted {formatDateTime(reg.payment_submitted_at)}. The organisers will check your payment screenshot and approve you. You&apos;ll get a
                    notification.
                  </p>
                )}
                {reg.status === "payment_verified" && <p>Payment verified — waiting for the organisers to approve you for the auction.</p>}
                {reg.status === "approved" && (
                  <p>
                    You&apos;re approved and in the auction pool
                    {reg.base_price !== null && (
                      <>
                        {" "}
                        with a base price of <strong className="text-slate-900">{formatMoney(reg.base_price, t.currency)}</strong>
                      </>
                    )}
                    .
                  </p>
                )}
                {reg.status === "rejected" && (
                  <p className="text-red-700">
                    Not approved{reg.rejection_reason ? `: ${reg.rejection_reason}` : "."} Registration is now closed, so please contact the organisers.
                  </p>
                )}
                {reg.status === "withdrawn" && <p>You withdrew this registration.</p>}
              </div>
              {reg.status === "approved" && (
                <Link href={`/tournaments/${t.slug}/auction`} className={buttonClass("primary", "md", "mt-1")}>
                  <Trophy aria-hidden /> Follow the auction live
                </Link>
              )}
            </div>
            {(reg.status === "payment_submitted" || reg.status === "payment_verified" || reg.status === "approved") && (
              <ol className="border-t border-slate-100 bg-slate-50/60 px-5 py-5 sm:px-8">
                {timeline.map((s, i) => (
                  <li key={s.label} className="relative flex gap-3 pb-5 last:pb-0">
                    {i < timeline.length - 1 && (
                      <span className={cn("absolute left-[13px] top-7 h-[calc(100%-1.5rem)] w-0.5", s.done ? "bg-brand-500" : "bg-slate-200")} aria-hidden />
                    )}
                    <span
                      className={cn(
                        "relative flex size-7 shrink-0 items-center justify-center rounded-full ring-4 ring-white",
                        s.done ? "bg-brand-600 text-white" : "bg-white text-slate-400 ring-slate-100",
                      )}
                    >
                      {s.done ? <CheckCircle2 className="size-4" aria-hidden /> : <Clock className="size-3.5" aria-hidden />}
                    </span>
                    <div className="pt-0.5">
                      <p className={cn("text-sm font-semibold", s.done ? "text-slate-900" : "text-slate-500")}>{s.label}</p>
                      <p className="text-xs text-slate-500">{s.done ? (s.at ? formatDateTime(s.at) : "Done") : "Pending"}</p>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </Card>

          {player && (
            <Card>
              <CardHeader title="Submitted details" icon={<ShieldCheck />} description="Only you and the organisers can see your mobile number and date of birth." />
              <CardBody className="flex flex-col gap-5 sm:flex-row">
                <Avatar src={player.photo_url} name={player.full_name} size={84} className="mx-auto sm:mx-0" />
                <dl className="grid flex-1 grid-cols-2 gap-x-4 gap-y-3 text-sm">
                  <Item label="Name" value={player.full_name} />
                  <Item label="Player ID" value={player.player_code} mono />
                  <Item label="Role" value={PLAYING_ROLES[player.playing_role]} />
                  <Item label="Mobile" value={details?.mobile} />
                  <Item label="Age" value={details?.age != null ? `${details.age} years` : undefined} />
                  <Item label="Jersey" value={details ? `${details.jersey_name} · #${details.jersey_number} · ${details.jersey_size}` : undefined} />
                </dl>
                {proofUrl && (
                  <a
                    href={proofUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group mx-auto shrink-0 text-center sm:mx-0"
                    title="Open payment screenshot"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={proofUrl}
                      alt="Payment screenshot"
                      className="h-36 w-28 rounded-xl border border-slate-200 object-cover shadow-card transition-opacity group-hover:opacity-80"
                    />
                    <span className="mt-1 block text-[11px] font-medium text-slate-500">Payment proof</span>
                  </a>
                )}
              </CardBody>
            </Card>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              {reg.status === "payment_submitted" && (
                <Link href={`/register/${t.slug}?edit=1`} className={buttonClass("outline")}>
                  Edit my submission
                </Link>
              )}
              <Link href={`/tournaments/${t.slug}`} className={buttonClass("ghost")}>
                View tournament
              </Link>
            </div>
            {reg.status !== "approved" && reg.status !== "withdrawn" && (
              <ActionForm action={withdrawAction} confirm="Withdraw your registration? You can register again while registration is open.">
                <input type="hidden" name="registration_id" value={reg.id} />
                <input type="hidden" name="slug" value={t.slug} />
                <SubmitButton variant="ghost" className="text-red-600 hover:bg-red-50 hover:text-red-700">
                  Withdraw
                </SubmitButton>
              </ActionForm>
            )}
          </div>
        </div>
      )}

      {showForm && (
        <div className="animate-fade-up">
          {reg?.status === "rejected" && (
            <Alert tone="error" className="mb-4">
              Your previous submission was not approved{reg.rejection_reason ? `: ${reg.rejection_reason}` : "."} Please correct it and submit again.
            </Alert>
          )}
          {reg?.status === "withdrawn" && (
            <Alert tone="info" className="mb-4">
              You withdrew earlier. You can register again below.
            </Alert>
          )}
          <div className="mb-4 flex items-center gap-3 rounded-xl border border-slate-200/80 bg-white px-4 py-3 shadow-card">
            <Avatar src={player?.photo_url ?? profile?.avatar_url} name={profile?.full_name || user.email || "You"} size={36} />
            <p className="min-w-0 text-sm text-slate-600">
              Signed in as <strong className="break-all font-semibold text-slate-900">{profile?.email ?? user.email}</strong>
              <span className="block text-xs text-slate-500">Not you? Sign out from the menu.</span>
            </p>
          </div>
          <RegistrationForm
            tournament={{
              id: t.id,
              slug: t.slug,
              name: t.name,
              registration_fee: t.registration_fee,
              currency: t.currency,
              payment_instructions: t.payment_instructions,
              payment_qr_url: t.payment_qr_url,
            }}
            userId={user.id}
            defaultName={profile?.full_name ?? ""}
            player={player}
            details={details}
            existingProofUrl={reg?.status === "payment_submitted" ? proofUrl : null}
          />
        </div>
      )}

      {!reg && !showForm && <Alert tone="warning">Registration is closed for this tournament.</Alert>}
    </div>
  );
}

function Item({ label, value, mono }: { label: string; value?: string | null; mono?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{label}</dt>
      <dd className={cn("mt-0.5 truncate font-medium text-slate-900", mono && "font-mono text-[13px]")}>{value || "—"}</dd>
    </div>
  );
}

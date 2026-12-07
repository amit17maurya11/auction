"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { Download, ImageUp, Lock, RefreshCw, Smartphone } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type { Player, RegistrationDetails } from "@/lib/types";
import { BATTING_STYLES, BOWLING_STYLES, formatMoney, PLAYING_ROLES } from "@/lib/format";
import { Field, Input, Options, Select } from "@/components/ui/form";
import { Spinner } from "@/components/ui/misc";
import { buttonClass } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { PhotoUpload } from "@/components/passport/photo-upload";
import { submitRegistration } from "./actions";

const PROOF_TYPES = ["image/jpeg", "image/png", "image/webp"];
const PROOF_MAX = 5 * 1024 * 1024;
const SIZES = ["XS", "S", "M", "L", "XL", "XXL", "XXXL"];

type T = {
  id: string;
  slug: string;
  name: string;
  registration_fee: number;
  currency: string;
  payment_instructions: string | null;
  payment_qr_url: string | null;
};

function Section({ n, title, children, hint }: { n: number; title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-card" aria-labelledby={`step-${n}`}>
      <div className="flex items-start gap-3 border-b border-slate-100 px-5 py-4 sm:px-6">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-brand-700 font-display text-base font-bold text-white">
          {n}
        </span>
        <div className="min-w-0">
          <h2 id={`step-${n}`} className="text-base font-semibold leading-6 text-slate-900">
            {title}
          </h2>
          {hint && <p className="mt-0.5 text-sm leading-5 text-slate-500">{hint}</p>}
        </div>
      </div>
      <div className="p-5 sm:p-6">{children}</div>
    </section>
  );
}

export function RegistrationForm({
  tournament: t,
  userId,
  defaultName,
  player,
  details,
  existingProofUrl,
}: {
  tournament: T;
  userId: string;
  defaultName: string;
  player: Player | null;
  details: RegistrationDetails | null;
  existingProofUrl: string | null;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [proofPreview, setProofPreview] = useState<string | null>(existingProofUrl);
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [name, setName] = useState(player?.full_name ?? defaultName);
  const formRef = useRef<HTMLFormElement>(null);
  const paid = t.registration_fee > 0;
  let n = 0;

  function onProof(file: File | undefined) {
    setError(null);
    if (!file) return;
    if (!PROOF_TYPES.includes(file.type)) return setError("Payment screenshot must be a JPG, PNG or WebP image.");
    if (file.size > PROOF_MAX) return setError("Payment screenshot must be 5 MB or smaller.");
    setProofFile(file);
    setProofPreview(URL.createObjectURL(file));
  }

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const fd = new FormData(e.currentTarget);
    if (!String(fd.get("photo_url") ?? "")) return setError("Upload your photo (section " + (paid ? 3 : 1) + ").");
    if (paid && !proofFile && !existingProofUrl) return setError("Upload the screenshot of your payment.");
    start(async () => {
      let proofPath: string | null = null;
      if (proofFile) {
        const ext = proofFile.type.split("/")[1];
        proofPath = `${userId}/${t.id}-${Date.now()}.${ext}`;
        const { error: upErr } = await createClient()
          .storage.from("payment-proofs")
          .upload(proofPath, proofFile, { contentType: proofFile.type, upsert: false });
        if (upErr) return setError(`Screenshot upload failed: ${upErr.message}`);
      }
      const get = (k: string) => String(fd.get(k) ?? "");
      const res = await submitRegistration({
        tournamentId: t.id,
        slug: t.slug,
        full_name: get("full_name"),
        photo_url: get("photo_url"),
        playing_role: get("playing_role") as never,
        batting_style: get("batting_style") as never,
        bowling_style: get("bowling_style") as never,
        city: get("city"),
        mobile: get("mobile"),
        date_of_birth: get("date_of_birth"),
        jersey_name: get("jersey_name"),
        jersey_number: get("jersey_number"),
        jersey_size: get("jersey_size") as never,
        proofPath,
        reference: get("reference"),
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      window.scrollTo({ top: 0 });
      router.refresh();
    });
  }

  return (
    <form ref={formRef} onSubmit={onSubmit} className="space-y-5" noValidate={false}>
      {paid && (
        <>
          <Section n={++n} title={`Pay the registration fee: ${formatMoney(t.registration_fee, t.currency)}`} hint="Scan the QR with any UPI app and pay the exact amount.">
            <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-start">
              <div className="w-full max-w-[17rem] shrink-0 rounded-2xl border border-slate-200 bg-white p-3 text-center shadow-card">
                {t.payment_qr_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={t.payment_qr_url} alt={`Payment QR code for ${t.name}`} className="aspect-square w-full rounded-xl object-contain" />
                ) : (
                  <div className="flex aspect-square w-full items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 text-sm text-slate-500">
                    The organisers haven&apos;t added a payment QR yet — use the payment details shown here.
                  </div>
                )}
                <p className="mt-2 flex items-center justify-center gap-1.5 text-xs font-medium text-slate-500">
                  <Smartphone className="size-3.5" aria-hidden /> GPay · PhonePe · Paytm · BHIM
                </p>
              </div>
              <div className="w-full flex-1 space-y-3 text-sm text-slate-700">
                <div className="rounded-2xl bg-ink-950 px-4 py-3 text-white">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-brand-300">Amount to pay</p>
                  <p className="font-display text-4xl font-bold tabular-nums leading-tight">{formatMoney(t.registration_fee, t.currency)}</p>
                </div>
                {t.payment_instructions && (
                  <div className="whitespace-pre-line rounded-xl border border-slate-200 bg-slate-50 p-3.5 leading-relaxed">{t.payment_instructions}</div>
                )}
                {t.payment_qr_url && (
                  <a
                    href={t.payment_qr_url}
                    download
                    target="_blank"
                    rel="noopener noreferrer"
                    className={buttonClass("outline", "sm")}
                  >
                    <Download aria-hidden /> Open / download QR code
                  </a>
                )}
                <p className="text-xs leading-5 text-slate-500">After paying, take a screenshot of the success screen showing the amount and transaction ID.</p>
              </div>
            </div>
          </Section>

          <Section n={++n} title="Upload your payment screenshot" hint="Only you and the organisers can see it.">
            <label
              className={cn(
                "group relative flex cursor-pointer flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed px-4 py-6 text-center transition-colors focus-within:border-brand-600 focus-within:ring-4 focus-within:ring-brand-600/15",
                proofPreview ? "border-brand-300 bg-brand-50/40" : "border-slate-300 bg-slate-50 hover:border-brand-400 hover:bg-brand-50/40",
              )}
            >
              <input type="file" accept={PROOF_TYPES.join(",")} className="sr-only" onChange={(e) => onProof(e.target.files?.[0])} aria-label="Payment screenshot" />
              {proofPreview ? (
                <>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={proofPreview} alt="Payment screenshot preview" className="max-h-72 rounded-xl border border-slate-200 bg-white object-contain shadow-card" />
                  <span className={buttonClass("outline", "sm", "pointer-events-none")}>
                    <RefreshCw aria-hidden /> Change screenshot
                  </span>
                </>
              ) : (
                <>
                  <span className="flex size-14 items-center justify-center rounded-2xl bg-white text-brand-700 shadow-card ring-1 ring-slate-200 transition-colors group-hover:text-brand-800">
                    <ImageUp className="size-7" aria-hidden />
                  </span>
                  <span>
                    <span className="block text-[15px] font-semibold text-slate-900">Tap to choose screenshot</span>
                    <span className="block text-xs text-slate-500">JPG, PNG or WebP · max 5 MB</span>
                  </span>
                </>
              )}
            </label>
            <Field label="UPI transaction / UTR number (optional)" htmlFor="reference" className="mt-4">
              <Input id="reference" name="reference" maxLength={120} placeholder="e.g. 412345678901" inputMode="numeric" />
            </Field>
          </Section>
        </>
      )}

      <Section n={++n} title="Your player details" hint="Saved to your permanent Player Passport — next tournament you won't need to type them again.">
        <div className="space-y-6">
          <PhotoUpload userId={userId} name={name} initialUrl={player?.photo_url ?? null} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Full name" htmlFor="full_name">
              <Input id="full_name" name="full_name" required minLength={2} maxLength={80} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
            </Field>
            <Field label="Mobile number" htmlFor="mobile" hint="Private — only the organisers can see it.">
              <Input id="mobile" name="mobile" type="tel" required inputMode="tel" placeholder="98765 43210" defaultValue={details?.mobile ?? ""} autoComplete="tel" />
            </Field>
            <Field label="Date of birth" htmlFor="date_of_birth" hint="Private — only the organisers can see it.">
              <Input id="date_of_birth" name="date_of_birth" type="date" required defaultValue={details?.date_of_birth ?? player?.date_of_birth ?? ""} />
            </Field>
            <Field label="Village / city (optional)" htmlFor="city">
              <Input id="city" name="city" maxLength={60} defaultValue={player?.city ?? ""} placeholder="Ketkipada" autoComplete="address-level2" />
            </Field>
          </div>
          <div className="border-t border-slate-100 pt-5">
            <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500">Cricket profile</p>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Playing role" htmlFor="playing_role">
                <Select id="playing_role" name="playing_role" required defaultValue={player?.playing_role ?? ""}>
                  <Options map={PLAYING_ROLES} includeEmpty="Choose role" />
                </Select>
              </Field>
              <Field label="Batting style" htmlFor="batting_style">
                <Select id="batting_style" name="batting_style" required defaultValue={player?.batting_style ?? "right_hand"}>
                  <Options map={BATTING_STYLES} />
                </Select>
              </Field>
              <Field label="Bowling style" htmlFor="bowling_style" className="sm:col-span-2">
                <Select id="bowling_style" name="bowling_style" required defaultValue={player?.bowling_style ?? "none"}>
                  <Options map={BOWLING_STYLES} />
                </Select>
              </Field>
            </div>
          </div>
        </div>
      </Section>

      <Section n={++n} title="Jersey details" hint="Used for printing your team jersey.">
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          <Field label="Name on jersey" htmlFor="jersey_name" className="col-span-2 sm:col-span-1">
            <Input id="jersey_name" name="jersey_name" required maxLength={20} defaultValue={details?.jersey_name ?? ""} placeholder="AMIT" className="uppercase tracking-wide" />
          </Field>
          <Field label="Jersey number" htmlFor="jersey_number">
            <Input id="jersey_number" name="jersey_number" type="number" required min={0} max={999} inputMode="numeric" defaultValue={details?.jersey_number ?? ""} placeholder="7" />
          </Field>
          <Field label="Jersey size" htmlFor="jersey_size">
            <Select id="jersey_size" name="jersey_size" required defaultValue={details?.jersey_size ?? ""}>
              <option value="">Choose size</option>
              {SIZES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      </Section>

      <div className="sticky bottom-0 z-20 -mx-4 border-t border-slate-200/80 bg-white/95 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:p-0 sm:backdrop-blur-none">
        {error && (
          <p role="alert" className="mb-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
            {error}
          </p>
        )}
        <button type="submit" disabled={pending} className={buttonClass("primary", "lg", "w-full")}>
          {pending && <Spinner />}
          {pending ? "Submitting…" : details ? "Update my registration" : "Submit registration"}
        </button>
        <p className="mt-2 flex items-center justify-center gap-1.5 text-xs text-slate-500">
          <Lock className="size-3.5" aria-hidden /> Your details are shared only with the tournament organisers.
        </p>
      </div>
    </form>
  );
}

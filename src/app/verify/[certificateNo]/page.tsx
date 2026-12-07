import Link from "next/link";
import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import type { Certificate } from "@/lib/types";
import { formatDate } from "@/lib/format";
import { Card, CardBody } from "@/components/ui/card";
import { LinkButton } from "@/components/ui/button";
import { CERTIFICATE_NO_RE } from "@/lib/passport/qr";
import { BadgeCheck, Download, FileQuestion, ShieldX } from "lucide-react";
import { Logo } from "@/components/brand/logo";

type Props = { params: Promise<{ certificateNo: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: `Verify ${decodeURIComponent((await params).certificateNo).toUpperCase()}`, robots: { index: false } };
}

export default async function VerifyCertificatePage({ params }: Props) {
  const no = decodeURIComponent((await params).certificateNo).toUpperCase();
  const supabase = await createClient();
  const cert = CERTIFICATE_NO_RE.test(no)
    ? (await supabase.from("certificates").select("*").eq("certificate_no", no).maybeSingle<Certificate>()).data
    : null;
  const [{ data: player }, { data: tournament }] = cert
    ? await Promise.all([
        supabase.from("players").select("player_code").eq("id", cert.player_id).maybeSingle<{ player_code: string }>(),
        supabase.from("tournaments").select("slug").eq("id", cert.tournament_id).maybeSingle<{ slug: string }>(),
      ])
    : [{ data: null }, { data: null }];

  const state = !cert ? "missing" : cert.revoked ? "revoked" : "valid";
  const banner = {
    valid: { cls: "from-brand-600 to-brand-800", Icon: BadgeCheck, title: "Authentic certificate", text: "This certificate was issued through CricAuction and is valid." },
    revoked: { cls: "from-red-600 to-red-800", Icon: ShieldX, title: "Certificate revoked", text: cert?.revoked_reason ?? "This certificate is no longer valid." },
    missing: { cls: "from-slate-600 to-slate-800", Icon: FileQuestion, title: "Certificate not found", text: "No certificate exists with this number. Check for typos." },
  }[state];

  return (
    <div className="mx-auto max-w-xl py-2 sm:py-8">
      <Card className="overflow-hidden">
        <div className={`bg-gradient-to-br ${banner.cls} px-6 py-8 text-center text-white`}>
          <div className="mx-auto flex size-16 items-center justify-center rounded-full bg-white/15 ring-4 ring-white/10">
            <banner.Icon className="size-8" aria-hidden />
          </div>
          <h1 className="mt-4 font-display text-3xl font-bold uppercase tracking-tight">{banner.title}</h1>
          <p className="mx-auto mt-1.5 max-w-sm text-sm text-white/90">{banner.text}</p>
        </div>
        <CardBody>
          <dl className="grid gap-5 text-sm sm:grid-cols-2">
            <Row label="Certificate number" value={<span className="font-mono">{no}</span>} />
            {cert && (
              <>
                <Row label="Awarded to" value={player ? <Link className="font-medium text-brand-700 hover:underline" href={`/players/${player.player_code}`}>{cert.player_name}</Link> : cert.player_name} />
                <Row label="Award" value={cert.award_title} />
                <Row
                  label="Tournament"
                  value={tournament ? <Link className="text-brand-700 hover:underline" href={`/tournaments/${tournament.slug}`}>{cert.tournament_name}</Link> : cert.tournament_name}
                />
                <Row label="Date of issue" value={formatDate(cert.issued_on)} />
                {player && <Row label="Player ID" value={<span className="font-mono">{player.player_code}</span>} />}
              </>
            )}
          </dl>
          <div className="mt-8 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-5">
            {state === "valid" && (
              <a href={`/api/certificates/${no}/pdf`} className="inline-flex h-11 items-center gap-2 rounded-lg px-3 text-sm font-semibold text-brand-700 hover:bg-brand-50">
                <Download className="size-4" aria-hidden /> Download PDF
              </a>
            )}
            <LinkButton href="/verify" variant="outline" className="ml-auto">
              Verify another
            </LinkButton>
          </div>
        </CardBody>
      </Card>
      <div className="mt-6 flex items-center justify-center gap-2 text-xs text-slate-500">
        Verified by <Logo compact className="scale-75" />
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <dt className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{label}</dt>
      <dd className="mt-1 text-[15px] font-medium text-slate-900">{value}</dd>
    </div>
  );
}

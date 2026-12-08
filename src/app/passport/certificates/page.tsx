import Link from "next/link";
import { Award, Download, FileBadge, ScrollText, ShieldCheck, Trophy } from "lucide-react";
import type { Metadata } from "next";
import { requirePlayer } from "@/lib/auth";
import type { Certificate } from "@/lib/types";
import { formatDate } from "@/lib/format";
import { Card, CardBody } from "@/components/ui/card";
import { EmptyState, PageHeader } from "@/components/ui/misc";
import { Badge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { PassportNav } from "@/components/passport/passport-nav";

export const metadata: Metadata = { title: "My certificates" };

export default async function CertificatesPage() {
  const { supabase, player } = await requirePlayer();
  const { data } = await supabase
    .from("certificates")
    .select("*")
    .eq("player_id", player.id)
    .order("issued_on", { ascending: false })
    .order("created_at", { ascending: false });
  const certs = (data as Certificate[]) ?? [];

  return (
    <div>
      <PageHeader
        eyebrow={player.player_code}
        title="Digital certificates"
        description="Download certificates for your tournament participation and awards. Each one has a unique number and a QR code anyone can scan to verify it."
      />
      <PassportNav />
      {certs.length === 0 ? (
        <EmptyState
          title="No certificates yet"
          description="Certificates are issued by organisers for participation, awards and Player of the Match performances."
          icon={<ScrollText />}
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {certs.map((c) => (
            <Card key={c.id} className={c.revoked ? "overflow-hidden opacity-75" : "overflow-hidden"}>
              <div className={c.revoked ? "h-1.5 bg-slate-300" : "h-1.5 bg-gradient-to-r from-gold-300 via-gold-500 to-brand-600"} aria-hidden />
              <CardBody className="flex h-full flex-col">
                <div className="flex items-start justify-between gap-2">
                  <span
                    className={
                      c.certificate_type === "participation"
                        ? "flex size-11 items-center justify-center rounded-xl bg-brand-50 text-brand-700"
                        : "flex size-11 items-center justify-center rounded-xl bg-gold-100 text-gold-600"
                    }
                    aria-hidden
                  >
                    {c.certificate_type === "participation" ? (
                      <ScrollText className="size-5" />
                    ) : c.certificate_type === "winner" ? (
                      <Trophy className="size-5" />
                    ) : c.certificate_type === "player_of_match" ? (
                      <Award className="size-5" />
                    ) : (
                      <FileBadge className="size-5" />
                    )}
                  </span>
                  {c.revoked ? (
                    <Badge tone="red">Revoked</Badge>
                  ) : (
                    <Badge tone="green">
                      <ShieldCheck aria-hidden /> Valid
                    </Badge>
                  )}
                </div>
                <h3 className="mt-3 font-display text-xl font-bold leading-tight text-slate-900">{c.award_title}</h3>
                <p className="mt-0.5 text-sm text-slate-600">{c.tournament_name}</p>
                <p className="mt-2 text-xs text-slate-500">Issued {formatDate(c.issued_on)}</p>
                <p className="mt-0.5 font-mono text-xs tracking-wide text-slate-500">{c.certificate_no}</p>
                {c.revoked && c.revoked_reason && <p className="mt-1 text-xs text-red-600">{c.revoked_reason}</p>}
                <div className="mt-auto flex flex-wrap gap-2 pt-5">
                  {!c.revoked && (
                    <a href={`/api/certificates/${c.certificate_no}/pdf`} className={buttonClass("primary", "sm")}>
                      <Download aria-hidden /> Download PDF
                    </a>
                  )}
                  <Link href={`/verify/${c.certificate_no}`} className={buttonClass("outline", "sm")}>
                    Verification page
                  </Link>
                </div>
              </CardBody>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { QrCode, ScanLine, ShieldCheck } from "lucide-react";
import { Card, CardBody } from "@/components/ui/card";
import { Input } from "@/components/ui/form";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Verify a certificate" };

export default async function VerifyLookupPage({ searchParams }: { searchParams: Promise<{ no?: string }> }) {
  const { no } = await searchParams;
  if (no?.trim()) redirect(`/verify/${encodeURIComponent(no.trim().toUpperCase())}`);
  return (
    <div className="mx-auto max-w-xl py-4 sm:py-10">
      <div className="text-center">
        <span className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-brand-700 text-white shadow-raised" aria-hidden>
          <ShieldCheck className="size-7" />
        </span>
        <p className="mt-5 text-xs font-semibold uppercase tracking-[0.14em] text-brand-700">Certificate verification</p>
        <h1 className="mt-2 font-display text-4xl font-bold tracking-tight text-slate-900">Is this certificate genuine?</h1>
        <p className="mx-auto mt-3 max-w-md text-[15px] leading-relaxed text-slate-600">
          Enter the certificate number printed on the certificate, or scan its QR code with your phone camera.
        </p>
      </div>
      <Card className="mt-8">
        <CardBody>
          <form method="get" className="flex flex-col gap-3 sm:flex-row">
            <Input name="no" placeholder="CERT-2026-XXXXXXXXXX" required aria-label="Certificate number" className="font-mono uppercase sm:flex-1" autoCapitalize="characters" spellCheck={false} />
            <Button type="submit">Verify</Button>
          </form>
        </CardBody>
      </Card>
      <ul className="mt-6 grid gap-3 text-sm text-slate-600 sm:grid-cols-2">
        <li className="flex items-start gap-2.5 rounded-xl bg-white p-3.5 ring-1 ring-slate-200/80">
          <QrCode className="mt-0.5 size-4 shrink-0 text-brand-700" aria-hidden /> Every certificate has a unique number and QR code.
        </li>
        <li className="flex items-start gap-2.5 rounded-xl bg-white p-3.5 ring-1 ring-slate-200/80">
          <ScanLine className="mt-0.5 size-4 shrink-0 text-brand-700" aria-hidden /> Revoked certificates are clearly marked as invalid.
        </li>
      </ul>
    </div>
  );
}

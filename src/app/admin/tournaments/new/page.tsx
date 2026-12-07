import { notFound } from "next/navigation";
import Link from "next/link";
import type { Metadata } from "next";
import { ChevronLeft, Sparkles } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { Card, CardBody } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/misc";
import { NewTournamentFields } from "@/components/admin/new-tournament-fields";
import { createTournament } from "./actions";

export const metadata: Metadata = { title: "New tournament" };

export default async function NewTournamentPage() {
  const { profile } = await requireUser("/admin/tournaments/new");
  if (profile.role !== "organizer" && profile.role !== "admin") notFound();
  return (
    <div className="mx-auto max-w-2xl">
      <Link href="/admin" className="mb-4 inline-flex items-center gap-1 text-sm font-medium text-slate-500 hover:text-slate-900">
        <ChevronLeft className="size-4" aria-hidden /> Admin
      </Link>
      <PageHeader
        eyebrow="Step 1 of 8"
        title="Create a tournament"
        description="Just the basics for now — it takes a minute. Next you'll see a checklist that guides you through payment, registration, teams and the auction."
      />
      <Card>
        <CardBody>
          <ActionForm action={createTournament} className="space-y-6">
            <NewTournamentFields />
            <div className="flex flex-col-reverse gap-3 border-t border-slate-100 pt-5 sm:flex-row sm:items-center sm:justify-between">
              <p className="flex items-center gap-1.5 text-xs text-slate-500">
                <Sparkles className="size-3.5 text-brand-600" aria-hidden /> It stays private (draft) until you open registration.
              </p>
              <SubmitButton size="lg" pendingText="Creating…" className="w-full sm:w-auto">
                Create tournament
              </SubmitButton>
            </div>
          </ActionForm>
        </CardBody>
      </Card>
    </div>
  );
}

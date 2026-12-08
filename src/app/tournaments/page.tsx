import type { Metadata } from "next";
import { getSession } from "@/lib/auth";
import type { Tournament } from "@/lib/types";
import { TOURNAMENT_STATUS } from "@/lib/format";
import { EmptyState, PageHeader, Pagination, parsePage } from "@/components/ui/misc";
import { FilterForm } from "@/components/ui/filter-form";
import { Input, Options, Select } from "@/components/ui/form";
import { Button } from "@/components/ui/button";
import { TournamentCard } from "@/components/tournament/tournament-card";
import { Search, Trophy } from "lucide-react";

export const metadata: Metadata = { title: "Tournaments" };
const PAGE_SIZE = 12;

export default async function TournamentsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const page = parsePage(sp.page);
  const q = (sp.q ?? "").trim().slice(0, 60);
  const status = sp.status && sp.status in TOURNAMENT_STATUS ? sp.status : "";
  const { supabase } = await getSession();

  let query = supabase
    .from("tournaments")
    .select("*", { count: "exact" })
    .eq("is_public", true)
    .neq("status", "draft")
    .order("start_date", { ascending: false, nullsFirst: false })
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
  if (q) query = query.or(`name.ilike.%${q.replace(/[%,()]/g, "")}%,city.ilike.%${q.replace(/[%,()]/g, "")}%`);
  if (status) query = query.eq("status", status);
  const { data, count, error } = await query;
  const tournaments = (data as Tournament[]) ?? [];

  return (
    <div>
      <PageHeader
        eyebrow="Tournaments"
        title="Find your next tournament"
        description="Register with your passport, follow live auctions, fixtures and leaderboards."
      />
      <FilterForm className="mb-8 grid gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-card sm:grid-cols-[1fr_220px_auto] sm:p-5">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
          <Input name="q" placeholder="Search by name or city" defaultValue={q} aria-label="Search" className="pl-10" />
        </div>
        <Select name="status" defaultValue={status} aria-label="Status">
          <Options map={Object.fromEntries(Object.entries(TOURNAMENT_STATUS).filter(([k]) => k !== "draft"))} includeEmpty="All statuses" />
        </Select>
        <Button type="submit" variant="secondary">
          Filter
        </Button>
      </FilterForm>
      {error && <p className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">Could not load tournaments: {error.message}</p>}
      {tournaments.length === 0 ? (
        <EmptyState title="No tournaments found" description="Try a different search or check back soon." icon={<Trophy />} />
      ) : (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {tournaments.map((t) => (
            <TournamentCard key={t.id} t={t} />
          ))}
        </div>
      )}
      <Pagination page={page} pageSize={PAGE_SIZE} total={count ?? 0} basePath="/tournaments" params={{ q, status }} />
    </div>
  );
}

import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import type { Player } from "@/lib/types";
import { formatDate } from "@/lib/format";
import { Card } from "@/components/ui/card";
import { Avatar, EmptyState, PageHeader, Pagination, parsePage } from "@/components/ui/misc";
import { FilterForm } from "@/components/ui/filter-form";
import { Input, Select } from "@/components/ui/form";
import { Button } from "@/components/ui/button";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { RoleBadge, VerifiedBadge } from "@/components/player/role-badge";
import { setVerified } from "./actions";

export const metadata: Metadata = { title: "Player passports" };
const PAGE_SIZE = 25;

export default async function AdminPlayers({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const { supabase, profile } = await requireUser("/admin/players");
  if (profile.role !== "admin") notFound();
  const page = parsePage(sp.page);
  const q = (sp.q ?? "").trim().replace(/[%,()]/g, "").slice(0, 60);
  const verified = sp.verified === "yes" || sp.verified === "no" ? sp.verified : "";

  let query = supabase
    .from("players")
    .select("*", { count: "exact" })
    .order("created_at", { ascending: false })
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
  if (q) query = query.or(`full_name.ilike.%${q}%,player_code.ilike.%${q}%,city.ilike.%${q}%`);
  if (verified) query = query.eq("is_verified", verified === "yes");
  const { data, count } = await query;
  const players = (data as Player[]) ?? [];

  return (
    <div>
      <PageHeader
        eyebrow={
          <Link href="/admin" className="hover:underline">
            ← Admin
          </Link>
        }
        title="Player passports"
        description="Verify player identities platform-wide. Editing name or date of birth resets verification automatically."
      />
      <FilterForm className="mb-4 grid gap-3 sm:grid-cols-[1fr_180px_auto]">
        <Input name="q" defaultValue={q} placeholder="Name, Player ID or city" aria-label="Search" />
        <Select name="verified" defaultValue={verified} aria-label="Verification">
          <option value="">All</option>
          <option value="yes">Verified</option>
          <option value="no">Unverified</option>
        </Select>
        <Button type="submit" variant="secondary">
          Filter
        </Button>
      </FilterForm>
      {players.length === 0 ? (
        <EmptyState title="No passports found" />
      ) : (
        <Card>
          <ul className="divide-y divide-slate-100">
            {players.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                <Avatar src={p.photo_url} name={p.full_name} size={40} />
                <div className="min-w-0 flex-1">
                  <Link href={`/players/${p.player_code}`} className="font-medium hover:underline">
                    {p.full_name}
                  </Link>
                  <p className="text-xs text-slate-500">
                    <span className="font-mono">{p.player_code}</span> · {p.city ?? "—"} · DOB {formatDate(p.date_of_birth)} · joined {formatDate(p.created_at)}
                  </p>
                </div>
                <RoleBadge role={p.playing_role} />
                <VerifiedBadge verified={p.is_verified} />
                <ActionForm action={setVerified} hideMessages confirm={p.is_verified ? "Remove verification?" : undefined}>
                  <input type="hidden" name="player_id" value={p.id} />
                  <input type="hidden" name="verified" value={p.is_verified ? "0" : "1"} />
                  <SubmitButton size="sm" variant={p.is_verified ? "ghost" : "primary"}>
                    {p.is_verified ? "Unverify" : "Verify"}
                  </SubmitButton>
                </ActionForm>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <Pagination page={page} pageSize={PAGE_SIZE} total={count ?? 0} basePath="/admin/players" params={{ q, verified }} />
    </div>
  );
}

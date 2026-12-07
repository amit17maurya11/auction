import { requireTournamentAdmin } from "@/lib/auth";
import type { AuditLog, Profile } from "@/lib/types";
import { formatDateTime } from "@/lib/format";
import { Card } from "@/components/ui/card";
import { EmptyState, Pagination, parsePage } from "@/components/ui/misc";
import { Badge } from "@/components/ui/badge";
import { FilterForm } from "@/components/ui/filter-form";
import { Select } from "@/components/ui/form";
import { Button } from "@/components/ui/button";

const PAGE_SIZE = 30;
const ENTITIES = [
  "tournaments",
  "tournament_staff",
  "registrations",
  "teams",
  "team_members",
  "auctions",
  "auction_lots",
  "bids",
  "squad_players",
  "matches",
  "player_match_stats",
  "tournament_awards",
  "player_achievements",
  "certificates",
];
const HIDDEN_KEYS = new Set(["id", "created_at", "updated_at", "tournament_id"]);

function fmt(v: unknown): string {
  if (v === null || v === undefined) return "∅";
  if (typeof v === "object") return JSON.stringify(v);
  const s = String(v);
  return s.length > 60 ? s.slice(0, 57) + "…" : s;
}

export default async function AuditPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { id } = await params;
  const sp = await searchParams;
  const { supabase, tournament: t } = await requireTournamentAdmin(id);
  const page = parsePage(sp.page);
  const entity = sp.entity && ENTITIES.includes(sp.entity) ? sp.entity : "";
  const action = sp.action && ["insert", "update", "delete"].includes(sp.action) ? sp.action : "";

  let q = supabase
    .from("audit_logs")
    .select("*", { count: "exact" })
    .eq("tournament_id", t.id)
    .order("created_at", { ascending: false })
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
  if (entity) q = q.eq("entity_type", entity);
  if (action) q = q.eq("action", action);
  const { data, count, error } = await q;
  const logs = (data as AuditLog[]) ?? [];
  const actorIds = [...new Set(logs.map((l) => l.actor_id).filter(Boolean))] as string[];
  const { data: actors } = actorIds.length ? await supabase.from("profiles").select("id, full_name, email").in("id", actorIds) : { data: [] };
  const actorBy = new Map(((actors as Pick<Profile, "id" | "full_name" | "email">[]) ?? []).map((a) => [a.id, a.full_name || a.email || "User"]));

  return (
    <div>
      <FilterForm className="mb-4 grid gap-3 sm:grid-cols-[220px_160px_auto]">
        <Select name="entity" defaultValue={entity} aria-label="Entity">
          <option value="">All records</option>
          {ENTITIES.map((e) => (
            <option key={e} value={e}>
              {e.replace(/_/g, " ")}
            </option>
          ))}
        </Select>
        <Select name="action" defaultValue={action} aria-label="Action">
          <option value="">All actions</option>
          <option value="insert">Created</option>
          <option value="update">Updated</option>
          <option value="delete">Deleted</option>
        </Select>
        <Button type="submit" variant="secondary">
          Filter
        </Button>
      </FilterForm>
      {error && <p className="mb-3 text-sm text-red-600">{error.message}</p>}
      {logs.length === 0 ? (
        <EmptyState title="No audit entries" description="Every change to registrations, auctions, scores and awards is recorded here." />
      ) : (
        <Card>
          <ul className="divide-y divide-slate-100">
            {logs.map((l) => {
              const entries = Object.entries(l.details ?? {}).filter(([k]) => !HIDDEN_KEYS.has(k));
              return (
                <li key={l.id} className="px-5 py-3 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={l.action === "insert" ? "green" : l.action === "delete" ? "red" : "blue"}>{l.action}</Badge>
                    <span className="font-medium">{l.entity_type.replace(/_/g, " ")}</span>
                    <span className="text-slate-500">
                      by {l.actor_id ? actorBy.get(l.actor_id) ?? `user ${l.actor_id.slice(0, 8)}` : "system"}
                    </span>
                    <span className="ml-auto text-xs text-slate-400">{formatDateTime(l.created_at)}</span>
                  </div>
                  {entries.length > 0 && (
                    <details className="mt-1">
                      <summary className="cursor-pointer text-xs text-slate-500">{entries.length} field(s)</summary>
                      <dl className="mt-2 grid gap-1 rounded-lg bg-slate-50 p-3 font-mono text-xs">
                        {entries.map(([k, v]) => {
                          const change = l.action === "update" && v && typeof v === "object" && "from" in (v as object);
                          return (
                            <div key={k} className="flex flex-wrap gap-2">
                              <dt className="text-slate-500">{k}:</dt>
                              <dd className="break-all">
                                {change ? (
                                  <>
                                    <span className="text-red-600 line-through">{fmt((v as { from: unknown }).from)}</span> →{" "}
                                    <span className="text-emerald-700">{fmt((v as { to: unknown }).to)}</span>
                                  </>
                                ) : (
                                  fmt(v)
                                )}
                              </dd>
                            </div>
                          );
                        })}
                      </dl>
                    </details>
                  )}
                </li>
              );
            })}
          </ul>
        </Card>
      )}
      <Pagination page={page} pageSize={PAGE_SIZE} total={count ?? 0} basePath={`/admin/tournaments/${t.id}/audit`} params={{ entity, action }} />
    </div>
  );
}

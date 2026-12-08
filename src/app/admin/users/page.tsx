import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { ChevronLeft, Search, ShieldCheck, Trash2, UserCog, Users } from "lucide-react";
import { requireUser } from "@/lib/auth";
import type { AppRole } from "@/lib/types";
import { formatDate, timeAgo } from "@/lib/format";
import { Card } from "@/components/ui/card";
import { Avatar, EmptyState, PageHeader, Pagination, parsePage } from "@/components/ui/misc";
import { Badge } from "@/components/ui/badge";
import { Input, Select } from "@/components/ui/form";
import { Button } from "@/components/ui/button";
import { FilterForm } from "@/components/ui/filter-form";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { deleteUser, setUserRole } from "./actions";

export const metadata: Metadata = { title: "Users & admins" };

const PAGE_SIZE = 25;
const ROLE_LABEL: Record<AppRole, string> = { user: "Player / user", organizer: "Organiser", admin: "Platform admin" };
const ROLE_TONE = { user: "slate", organizer: "blue", admin: "purple" } as const;

type Row = {
  id: string;
  email: string;
  full_name: string;
  role: AppRole;
  created_at: string;
  last_sign_in_at: string | null;
  player_code: string | null;
  player_name: string | null;
  registrations: number;
  total: number;
};

export default async function UsersAdmin({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const { supabase, user, profile } = await requireUser("/admin/users");
  if (profile.role !== "admin") notFound();
  const page = parsePage(sp.page);
  const q = (sp.q ?? "").trim().slice(0, 80);
  const { data, error } = await supabase.rpc("admin_list_users", { p_search: q || null, p_limit: PAGE_SIZE, p_offset: (page - 1) * PAGE_SIZE });
  const rows = (data as Row[]) ?? [];
  const total = rows[0]?.total ?? 0;

  return (
    <div>
      <Link href="/admin" className="mb-3 inline-flex items-center gap-1 text-sm font-medium text-slate-500 hover:text-slate-900">
        <ChevronLeft className="size-4" aria-hidden /> Admin
      </Link>
      <PageHeader
        eyebrow="Platform admin"
        title="Users & admins"
        description="Everyone with an account. Make someone an organiser (they can create tournaments) or a platform admin (full access), or delete an account."
      />

      <FilterForm className="mb-6 flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
          <Input name="q" defaultValue={q} placeholder="Search name, email or Player ID" aria-label="Search users" className="pl-10" />
        </div>
        <Button type="submit" variant="secondary">
          Search
        </Button>
      </FilterForm>

      {error && <p className="mb-4 text-sm text-red-600">{error.message}</p>}
      <p className="mb-3 text-sm text-slate-600">
        <strong className="text-slate-900">{total}</strong> account{total === 1 ? "" : "s"}
      </p>

      {rows.length === 0 ? (
        <EmptyState icon={<Users />} title="No accounts found" description="Try a different search." />
      ) : (
        <ul className="space-y-3">
          {rows.map((u) => {
            const isMe = u.id === user.id;
            return (
              <li key={u.id}>
                <Card className="p-4 sm:p-5">
                  <div className="flex flex-col gap-4 lg:flex-row lg:items-center">
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <Avatar name={u.full_name || u.email} size={44} />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-slate-900">{u.full_name || "—"}</span>
                          <Badge tone={ROLE_TONE[u.role]}>
                            {u.role === "admin" && <ShieldCheck aria-hidden />} {ROLE_LABEL[u.role]}
                          </Badge>
                          {isMe && <Badge tone="brand">You</Badge>}
                        </div>
                        <p className="truncate text-sm text-slate-600">{u.email}</p>
                        <p className="mt-0.5 text-xs text-slate-500">
                          Joined {formatDate(u.created_at)} · Last sign-in {u.last_sign_in_at ? timeAgo(u.last_sign_in_at) : "never"}
                          {u.player_code ? (
                            <>
                              {" · Passport "}
                              <Link href={`/players/${u.player_code}`} className="font-mono text-brand-700 hover:underline" target="_blank">
                                {u.player_code}
                              </Link>
                              {` · ${u.registrations} registration${u.registrations === 1 ? "" : "s"}`}
                            </>
                          ) : (
                            " · No passport"
                          )}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                      <ActionForm action={setUserRole} className="flex items-center gap-2" hideMessages={false}>
                        <input type="hidden" name="user_id" value={u.id} />
                        <Select name="role" defaultValue={u.role} aria-label={`Role for ${u.email}`} className="h-10 w-44" disabled={isMe}>
                          <option value="user">Player / user</option>
                          <option value="organizer">Organiser</option>
                          <option value="admin">Platform admin</option>
                        </Select>
                        <SubmitButton size="sm" variant="outline" disabled={isMe} pendingText="Saving…">
                          <UserCog aria-hidden /> Save role
                        </SubmitButton>
                      </ActionForm>
                      {!isMe && u.role !== "admin" && (
                        <ActionForm
                          action={deleteUser}
                          confirm={`Delete ${u.email}? Their account, Player Passport, registrations and payment screenshots are removed. This cannot be undone.`}
                        >
                          <input type="hidden" name="user_id" value={u.id} />
                          <SubmitButton size="sm" variant="danger" pendingText="Deleting…">
                            <Trash2 aria-hidden /> Delete
                          </SubmitButton>
                        </ActionForm>
                      )}
                    </div>
                  </div>
                </Card>
              </li>
            );
          })}
        </ul>
      )}
      <Pagination page={page} pageSize={PAGE_SIZE} total={Number(total)} basePath="/admin/users" params={{ q }} />
      <p className="mt-6 text-xs text-slate-500">
        To delete another platform admin, first change their role to Player / user. You can&apos;t change your own role or delete yourself.
      </p>
    </div>
  );
}

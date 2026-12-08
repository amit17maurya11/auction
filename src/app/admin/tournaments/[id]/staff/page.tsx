import { requireTournamentAdmin } from "@/lib/auth";
import type { Profile } from "@/lib/types";
import { formatDate } from "@/lib/format";
import { UserCog, UserPlus, Users } from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Avatar } from "@/components/ui/misc";
import { PageIntro } from "@/components/admin/page-intro";
import { Field, Input, Select } from "@/components/ui/form";
import { Badge } from "@/components/ui/badge";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { addStaff, removeStaff } from "./actions";

export default async function StaffAdmin({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, tournament: t } = await requireTournamentAdmin(id);
  const { data } = await supabase.from("tournament_staff").select("user_id, role, created_at").eq("tournament_id", t.id).order("created_at");
  const staff = (data as { user_id: string; role: "admin" | "scorer"; created_at: string }[]) ?? [];
  const ids = [...staff.map((s) => s.user_id), ...(t.created_by ? [t.created_by] : [])];
  const { data: profiles } = ids.length ? await supabase.from("profiles").select("id, full_name, email").in("id", ids) : { data: [] };
  const byId = new Map(((profiles as Pick<Profile, "id" | "full_name" | "email">[]) ?? []).map((p) => [p.id, p]));
  const creator = t.created_by ? byId.get(t.created_by) : null;

  return (
    <div>
      <PageIntro icon={<UserCog />}>
        Add people who help you run the tournament. <strong>Scorers</strong> can only enter match scores. <strong>Admins</strong> can do everything you can. They must sign
        up on this website first.
      </PageIntro>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader icon={<Users />} title="Your helpers" description={`${staff.length + (creator ? 1 : 0)} people can manage this tournament.`} />
          <ul className="divide-y divide-slate-100">
            {creator && (
              <li className="flex items-center gap-3 px-5 py-3.5 sm:px-6">
                <Avatar name={creator.full_name || creator.email || "Organiser"} size={40} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold text-slate-900">{creator.full_name || creator.email}</span>
                  <span className="block truncate text-sm text-slate-500">{creator.email}</span>
                </span>
                <Badge tone="brand">Organiser</Badge>
              </li>
            )}
            {staff.map((s) => {
              const p = byId.get(s.user_id);
              return (
                <li key={s.user_id} className="flex flex-wrap items-center gap-3 px-5 py-3.5 sm:px-6">
                  <Avatar name={p?.full_name || p?.email || "User"} size={40} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold text-slate-900">{p?.full_name || p?.email || "User"}</span>
                    <span className="block truncate text-sm text-slate-500">
                      {p?.email} · added {formatDate(s.created_at)}
                    </span>
                  </span>
                  <Badge tone={s.role === "admin" ? "purple" : "blue"}>{s.role === "admin" ? "Admin" : "Scorer"}</Badge>
                  <ActionForm action={removeStaff} confirm="Remove this helper?" hideMessages>
                    <input type="hidden" name="tournament_id" value={t.id} />
                    <input type="hidden" name="user_id" value={s.user_id} />
                    <SubmitButton variant="ghost" size="sm" className="text-red-600 hover:bg-red-50">
                      Remove
                    </SubmitButton>
                  </ActionForm>
                </li>
              );
            })}
            {staff.length === 0 && <li className="px-5 py-5 text-sm text-slate-500 sm:px-6">No helpers yet. Add a scorer for each match day so scores go live straight away.</li>}
          </ul>
        </Card>
        <Card className="h-fit">
          <CardHeader icon={<UserPlus />} title="Add a helper" />
          <CardBody>
            <ActionForm action={addStaff} className="space-y-4" resetOnSuccess>
              <input type="hidden" name="tournament_id" value={t.id} />
              <Field label="Their email" hint="The email they used to sign up.">
                <Input name="email" type="email" required autoComplete="off" placeholder="scorer@gmail.com" />
              </Field>
              <Field label="What can they do?">
                <Select name="role" defaultValue="scorer">
                  <option value="scorer">Scorer — enter match scores only</option>
                  <option value="admin">Admin — manage everything</option>
                </Select>
              </Field>
              <SubmitButton className="w-full">Add helper</SubmitButton>
            </ActionForm>
          </CardBody>
        </Card>
      </div>
    </div>
  );
}

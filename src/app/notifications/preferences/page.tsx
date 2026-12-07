import { NotificationTypeIcon } from "../type-icon";
import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import type { NotificationType } from "@/lib/types";
import { Card, CardBody } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/misc";
import { LinkButton } from "@/components/ui/button";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { savePreferences } from "../actions";

export const metadata: Metadata = { title: "Notification preferences" };

export default async function PreferencesPage() {
  const { supabase, user } = await requireUser("/notifications/preferences");
  const [{ data: types }, { data: prefs }] = await Promise.all([
    supabase.from("notification_types").select("*").order("sort_order"),
    supabase.from("notification_preferences").select("type, in_app, email").eq("user_id", user.id),
  ]);
  const prefMap = new Map(((prefs as { type: string; in_app: boolean; email: boolean | null }[]) ?? []).map((p) => [p.type, p]));
  const typeList = (types as (NotificationType & { email_default: boolean })[]) ?? [];

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader
        title="Notification preferences"
        description="Choose what you hear about — in the app (bell icon) and by email."
        actions={
          <LinkButton href="/notifications" variant="ghost" size="sm">
            <ArrowLeft aria-hidden /> Notifications
          </LinkButton>
        }
      />
      <Card>
        <CardBody>
          <ActionForm action={savePreferences} className="space-y-1">
            <div className="flex justify-end gap-6 pb-2 pr-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500" aria-hidden>
              <span className="w-11 text-center">In app</span>
              <span className="w-11 text-center">Email</span>
            </div>
            <ul className="divide-y divide-slate-100">
              {typeList.map((t) => {
                const p = prefMap.get(t.code);
                const inApp = p ? p.in_app : true;
                const email = p?.email ?? t.email_default;
                return (
                  <li key={t.code} className="flex min-h-14 items-center gap-3 py-3">
                    <NotificationTypeIcon type={t.code} />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold text-slate-900">{t.label}</span>
                      <span className="block text-xs leading-5 text-slate-500">{t.description}</span>
                    </span>
                    <span className="flex shrink-0 gap-6">
                      <label className="flex min-h-11 cursor-pointer items-center" title={`${t.label} in the app`}>
                        <input type="checkbox" name={`type:${t.code}`} defaultChecked={inApp} className="peer sr-only" aria-label={`${t.label} in the app`} />
                        <span aria-hidden className="relative h-6 w-11 shrink-0 rounded-full bg-slate-300 transition-colors after:absolute after:left-0.5 after:top-0.5 after:size-5 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:bg-brand-600 peer-checked:after:translate-x-5 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand-600" />
                      </label>
                      <label className="flex min-h-11 cursor-pointer items-center" title={`${t.label} by email`}>
                        <input type="checkbox" name={`email:${t.code}`} defaultChecked={email} className="peer sr-only" aria-label={`${t.label} by email`} />
                        <span aria-hidden className="relative h-6 w-11 shrink-0 rounded-full bg-slate-300 transition-colors after:absolute after:left-0.5 after:top-0.5 after:size-5 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:bg-brand-600 peer-checked:after:translate-x-5 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand-600" />
                      </label>
                    </span>
                  </li>
                );
              })}
            </ul>
            <div className="flex justify-end border-t border-slate-100 pt-4">
              <SubmitButton>Save preferences</SubmitButton>
            </div>
          </ActionForm>
        </CardBody>
      </Card>
    </div>
  );
}

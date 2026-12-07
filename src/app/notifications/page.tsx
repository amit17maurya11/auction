import Link from "next/link";
import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import type { NotificationRow } from "@/lib/types";
import { formatDateTime, timeAgo } from "@/lib/format";
import { Card } from "@/components/ui/card";
import { EmptyState, PageHeader, Pagination, parsePage } from "@/components/ui/misc";
import { LinkButton } from "@/components/ui/button";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { cn } from "@/components/ui/cn";
import { NotificationTypeIcon } from "./type-icon";
import { BellOff, Check, CheckCheck, Settings2, Trash2 } from "lucide-react";
import { deleteNotification, deleteReadNotifications, markAllNotificationsRead, markNotificationRead } from "./actions";

export const metadata: Metadata = { title: "Notifications" };
const PAGE_SIZE = 20;

export default async function NotificationsPage({ searchParams }: { searchParams: Promise<{ page?: string; filter?: string }> }) {
  const { supabase, user } = await requireUser("/notifications");
  const sp = await searchParams;
  const page = parsePage(sp.page);
  const unreadOnly = sp.filter === "unread";
  const from = (page - 1) * PAGE_SIZE;

  let q = supabase
    .from("notifications")
    .select("*", { count: "exact" })
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .range(from, from + PAGE_SIZE - 1);
  if (unreadOnly) q = q.is("read_at", null);
  const [{ data, count }, { count: unread }] = await Promise.all([
    q,
    supabase.from("notifications").select("id", { count: "exact", head: true }).eq("user_id", user.id).is("read_at", null),
  ]);
  const items = (data as NotificationRow[]) ?? [];

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title="Notifications"
        description={`${unread ?? 0} unread`}
        actions={
          <>
            <ActionForm action={markAllNotificationsRead} hideMessages>
              <SubmitButton variant="outline" size="sm" disabled={!unread}>
                <CheckCheck aria-hidden /> Mark all read
              </SubmitButton>
            </ActionForm>
            <ActionForm action={deleteReadNotifications} hideMessages confirm="Delete all read notifications?">
              <SubmitButton variant="ghost" size="sm">
                Clear read
              </SubmitButton>
            </ActionForm>
            <LinkButton href="/notifications/preferences" variant="ghost" size="sm">
              <Settings2 aria-hidden /> Preferences
            </LinkButton>
          </>
        }
      />
      <nav className="mb-5 inline-flex gap-1 rounded-xl border border-slate-200 bg-white p-1 shadow-card" aria-label="Filter">
        {[
          { href: "/notifications", label: "All", active: !unreadOnly },
          { href: "/notifications?filter=unread", label: `Unread (${unread ?? 0})`, active: unreadOnly },
        ].map((t) => (
          <Link
            key={t.href}
            href={t.href}
            aria-current={t.active ? "page" : undefined}
            className={cn(
              "inline-flex h-9 items-center rounded-lg px-3.5 text-sm font-medium transition-colors",
              t.active ? "bg-slate-900 text-white shadow-sm" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900",
            )}
          >
            {t.label}
          </Link>
        ))}
      </nav>
      {items.length === 0 ? (
        <EmptyState title={unreadOnly ? "No unread notifications" : "No notifications yet"} description="Updates about registrations, auctions, matches and achievements will appear here." icon={<BellOff />} />
      ) : (
        <Card className="divide-y divide-slate-100 overflow-hidden">
          {items.map((n) => (
            <div key={n.id} className={cn("relative flex gap-3 px-4 py-4 sm:px-5", !n.read_at && "bg-brand-50/40")}>
              {!n.read_at && <span className="absolute inset-y-0 left-0 w-1 bg-brand-600" aria-hidden />}
              <NotificationTypeIcon type={n.type} />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <p className={cn("text-[15px] text-slate-900", n.read_at ? "font-medium" : "font-semibold")}>
                    {!n.read_at && <span className="sr-only">Unread: </span>}
                    {n.link ? (
                      <Link href={n.link} className="hover:underline">
                        {n.title}
                      </Link>
                    ) : (
                      n.title
                    )}
                  </p>
                  <time className="text-xs text-slate-500" dateTime={n.created_at} title={formatDateTime(n.created_at)}>
                    {timeAgo(n.created_at)}
                  </time>
                </div>
                {n.body && <p className="mt-0.5 text-sm leading-relaxed text-slate-600">{n.body}</p>}
                <div className="-ml-3 mt-1.5 flex gap-1">
                  <ActionForm action={markNotificationRead} hideMessages>
                    <input type="hidden" name="id" value={n.id} />
                    <input type="hidden" name="read" value={String(!n.read_at)} />
                    <SubmitButton variant="ghost" size="sm">
                      <Check aria-hidden /> {n.read_at ? "Mark unread" : "Mark read"}
                    </SubmitButton>
                  </ActionForm>
                  <ActionForm action={deleteNotification} hideMessages>
                    <input type="hidden" name="id" value={n.id} />
                    <SubmitButton variant="ghost" size="sm" className="text-red-600 hover:bg-red-50 hover:text-red-700">
                      <Trash2 aria-hidden /> Delete
                    </SubmitButton>
                  </ActionForm>
                </div>
              </div>
            </div>
          ))}
        </Card>
      )}
      <Pagination page={page} pageSize={PAGE_SIZE} total={count ?? 0} basePath="/notifications" params={{ filter: sp.filter }} />
    </div>
  );
}

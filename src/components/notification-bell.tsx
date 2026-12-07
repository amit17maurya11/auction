"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Bell } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type { NotificationRow } from "@/lib/types";
import { timeAgo } from "@/lib/format";
import { cn } from "./ui/cn";
import { NotificationTypeIcon } from "@/app/notifications/type-icon";

/** Header bell with realtime unread count and a dropdown of recent notifications. */
export function NotificationBell({ userId }: { userId: string }) {
  const supabase = createClient();
  const [items, setItems] = useState<NotificationRow[]>([]);
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const ref = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    const [{ data }, { count }] = await Promise.all([
      supabase.from("notifications").select("*").order("created_at", { ascending: false }).limit(8),
      supabase.from("notifications").select("id", { count: "exact", head: true }).is("read_at", null),
    ]);
    setItems((data as NotificationRow[]) ?? []);
    setUnread(count ?? 0);
    setLoading(false);
  }, [supabase]);

  useEffect(() => {
    load();
    const channel = supabase
      .channel(`notifications:${userId}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "notifications", filter: `user_id=eq.${userId}` },
        (payload: { new: unknown }) => {
          setItems((prev) => [payload.new as NotificationRow, ...prev].slice(0, 8));
          setUnread((n) => n + 1);
        },
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [supabase, userId, load]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  async function markAllRead() {
    await supabase.rpc("mark_all_notifications_read");
    setUnread(0);
    setItems((prev) => prev.map((n) => ({ ...n, read_at: n.read_at ?? new Date().toISOString() })));
  }

  async function markRead(id: string) {
    const target = items.find((n) => n.id === id);
    if (!target || target.read_at) return;
    await supabase.from("notifications").update({ read_at: new Date().toISOString() }).eq("id", id);
    setUnread((n) => Math.max(0, n - 1));
  }

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="relative flex size-11 items-center justify-center rounded-lg text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
        aria-label={`Notifications${unread ? ` (${unread} unread)` : ""}`}
        aria-expanded={open}
      >
        <Bell className="size-5" />
        {unread > 0 && (
          <span className="absolute right-1 top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white ring-2 ring-white">
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </button>
      {open && (
        <div className="absolute right-0 top-12 z-50 w-[min(24rem,calc(100vw-2rem))] origin-top-right animate-fade-up overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-raised ring-1 ring-black/5">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
            <span className="text-sm font-semibold">Notifications</span>
            <button
              type="button"
              onClick={markAllRead}
              disabled={unread === 0}
              className="text-xs font-medium text-brand-700 hover:underline disabled:text-slate-400 disabled:no-underline"
            >
              Mark all read
            </button>
          </div>
          <ul className="max-h-96 divide-y divide-slate-100 overflow-y-auto">
            {loading && <li className="px-4 py-6 text-center text-sm text-slate-500">Loading…</li>}
            {!loading && items.length === 0 && (
              <li className="px-4 py-6 text-center text-sm text-slate-500">You&apos;re all caught up.</li>
            )}
            {items.map((n) => (
              <li key={n.id}>
                <Link
                  href={n.link || "/notifications"}
                  onClick={() => {
                    markRead(n.id);
                    setOpen(false);
                  }}
                  className={cn("block px-4 py-3 hover:bg-slate-50", !n.read_at && "bg-brand-50/50")}
                >
                  <div className="flex items-start gap-3">
                    <NotificationTypeIcon type={n.type} className="size-8 [&_svg]:size-4" />
                    <div className="min-w-0 flex-1">
                      <p className={cn("text-sm text-slate-900", n.read_at ? "font-medium" : "font-semibold")}>{n.title}</p>
                      {n.body && <p className="mt-0.5 line-clamp-2 text-xs text-slate-600">{n.body}</p>}
                      <p className="mt-1 text-[11px] text-slate-500">{timeAgo(n.created_at)}</p>
                    </div>
                    {!n.read_at && <span className="mt-1.5 size-2 shrink-0 rounded-full bg-brand-600" aria-label="Unread" />}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
          <Link
            href="/notifications"
            onClick={() => setOpen(false)}
            className="block border-t border-slate-100 px-4 py-2.5 text-center text-sm font-medium text-brand-700 hover:bg-slate-50"
          >
            View all · Preferences
          </Link>
        </div>
      )}
    </div>
  );
}

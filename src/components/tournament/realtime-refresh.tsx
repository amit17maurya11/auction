"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/components/ui/cn";

type Sub = { table: string; filter?: string };

/**
 * Subscribes to Postgres changes and re-renders the server component tree
 * (router.refresh) when any of the given tables change. Debounced.
 */
export function RealtimeRefresh({ channel, subscriptions, label = "Live updates" }: { channel: string; subscriptions: Sub[]; label?: string }) {
  const router = useRouter();
  const [status, setStatus] = useState<"connecting" | "live" | "offline">("connecting");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const key = JSON.stringify(subscriptions);

  useEffect(() => {
    const supabase = createClient();
    const subs: Sub[] = JSON.parse(key);
    let ch = supabase.channel(`${channel}:${Math.random().toString(36).slice(2)}`);
    for (const s of subs) {
      ch = ch.on(
        "postgres_changes",
        { event: "*", schema: "public", table: s.table, ...(s.filter ? { filter: s.filter } : {}) },
        () => {
          if (timer.current) clearTimeout(timer.current);
          timer.current = setTimeout(() => router.refresh(), 250);
        },
      );
    }
    ch.subscribe((st: string) => {
      if (st === "SUBSCRIBED") setStatus("live");
      else if (st === "CHANNEL_ERROR" || st === "TIMED_OUT" || st === "CLOSED") setStatus("offline");
    });
    return () => {
      if (timer.current) clearTimeout(timer.current);
      supabase.removeChannel(ch);
    };
  }, [channel, key, router]);

  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-slate-500" aria-live="polite">
      <span
        className={cn(
          "size-2 rounded-full",
          status === "live" ? "animate-pulse bg-emerald-500" : status === "offline" ? "bg-red-400" : "bg-amber-400",
        )}
      />
      {status === "live" ? label : status === "offline" ? "Realtime offline — refresh to update" : "Connecting…"}
    </span>
  );
}

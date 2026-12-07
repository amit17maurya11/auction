"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";
import { cn } from "./cn";
import { Spinner } from "./misc";

/** GET-style filter form: writes fields into the query string (resets page). */
export function FilterForm({ children, className }: { children: React.ReactNode; className?: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, start] = useTransition();
  return (
    <form
      className={cn("relative", className)}
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        const qs = new URLSearchParams(params.toString());
        for (const [k, v] of fd.entries()) {
          if (typeof v === "string" && v.trim() !== "") qs.set(k, v.trim());
          else qs.delete(k);
        }
        qs.delete("page");
        start(() => router.push(`${pathname}?${qs.toString()}`));
      }}
    >
      {children}
      {pending && (
        <span className="absolute -top-6 right-0 flex items-center gap-1 text-xs text-slate-500">
          <Spinner /> Updating…
        </span>
      )}
    </form>
  );
}

"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useTransition } from "react";
import { cn } from "./cn";
import { Spinner } from "./misc";

const DEBOUNCE_MS = 350;

/**
 * GET-style filter form that applies itself live:
 * - typing in a text/search box updates the results after a short pause (debounced);
 * - dropdowns, checkboxes and radios apply immediately;
 * - pressing Enter / the submit button applies at once.
 * Values are written to the query string (page resets to 1), so filtered
 * views can be shared and survive a refresh.
 */
export function FilterForm({ children, className }: { children: React.ReactNode; className?: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, start] = useTransition();
  const formRef = useRef<HTMLFormElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastQuery = useRef<string>(params.toString());

  useEffect(() => {
    lastQuery.current = params.toString();
  }, [params]);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  const apply = useCallback(
    (mode: "push" | "replace") => {
      const form = formRef.current;
      if (!form) return;
      const qs = new URLSearchParams(params.toString());
      // Clear every field this form controls (so unticked checkboxes and
      // emptied boxes remove their filter), then set the current values.
      for (const el of Array.from(form.elements) as HTMLInputElement[]) {
        if (el.name) qs.delete(el.name);
      }
      for (const [k, v] of new FormData(form).entries()) {
        if (typeof v === "string" && v.trim() !== "") qs.set(k, v.trim());
      }
      qs.delete("page");
      const next = qs.toString();
      if (next === lastQuery.current) return;
      lastQuery.current = next;
      const url = next ? `${pathname}?${next}` : pathname;
      start(() => (mode === "push" ? router.push(url, { scroll: false }) : router.replace(url, { scroll: false })));
    },
    [params, pathname, router],
  );

  function onChange(e: React.FormEvent<HTMLFormElement>) {
    const el = e.target as unknown as HTMLInputElement | HTMLSelectElement;
    if (!el.name) return;
    const isText = el instanceof HTMLInputElement && ["text", "search", "email", "tel", "number", "url", ""].includes(el.type);
    if (timer.current) clearTimeout(timer.current);
    if (isText) {
      timer.current = setTimeout(() => apply("replace"), DEBOUNCE_MS);
    } else {
      apply("push");
    }
  }

  return (
    <form
      ref={formRef}
      role="search"
      className={cn("relative", className)}
      onInput={onChange}
      onChange={(e) => {
        // text inputs are handled (debounced) by onInput; selects/checkboxes here
        const el = e.target as unknown as HTMLInputElement;
        if (el instanceof HTMLSelectElement || el.type === "checkbox" || el.type === "radio") onChange(e);
      }}
      onSubmit={(e) => {
        e.preventDefault();
        if (timer.current) clearTimeout(timer.current);
        apply("push");
      }}
    >
      {children}
      <span
        className={cn(
          "pointer-events-none absolute -top-6 right-0 flex items-center gap-1 text-xs text-slate-500 transition-opacity",
          pending ? "opacity-100" : "opacity-0",
        )}
        aria-live="polite"
      >
        {pending && (
          <>
            <Spinner /> Updating…
          </>
        )}
      </span>
    </form>
  );
}

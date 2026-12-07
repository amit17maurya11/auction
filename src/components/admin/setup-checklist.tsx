import Link from "next/link";
import { ArrowRight, Check, ListChecks } from "lucide-react";
import type { SetupStep } from "./setup-state";
import { buttonClass } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";

/**
 * Numbered organiser checklist. Exactly one step is "current" and gets a
 * prominent "Do this now" button; `extra` lets a step render inline content
 * (e.g. the registration link card on step 3).
 */
export function SetupChecklist({ steps, extra = {} }: { steps: SetupStep[]; extra?: Record<string, React.ReactNode> }) {
  const done = steps.filter((s) => s.status === "done").length;
  const pct = Math.round((done / steps.length) * 100);
  const allDone = done === steps.length;
  return (
    <section aria-labelledby="setup-title" className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-card">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4 sm:px-6">
        <div className="flex items-center gap-3">
          <span className="flex size-9 items-center justify-center rounded-xl bg-brand-50 text-brand-700" aria-hidden>
            <ListChecks className="size-[18px]" />
          </span>
          <div>
            <h2 id="setup-title" className="text-[15px] font-semibold text-slate-900">
              Setup checklist
            </h2>
            <p className="text-sm text-slate-500">{allDone ? "Everything is done. Great tournament!" : "Follow the steps in order. The green button shows what to do next."}</p>
          </div>
        </div>
        <div className="flex items-center gap-3" aria-label={`${done} of ${steps.length} steps done`}>
          <div className="h-2 w-32 overflow-hidden rounded-full bg-slate-100">
            <div className="h-full rounded-full bg-brand-600 transition-[width] duration-500" style={{ width: `${pct}%` }} />
          </div>
          <span className="text-sm font-semibold tabular-nums text-slate-700">
            {done}/{steps.length}
          </span>
        </div>
      </div>
      <ol className="divide-y divide-slate-100">
        {steps.map((s) => {
          const current = s.status === "current";
          return (
            <li
              key={s.key}
              id={`step-${s.key}`}
              className={cn("relative px-5 py-4 sm:px-6", current && "bg-brand-50/70")}
              aria-current={current ? "step" : undefined}
            >
              {current && <span className="absolute inset-y-0 left-0 w-1 bg-brand-600" aria-hidden />}
              <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
                <span
                  className={cn(
                    "flex size-9 shrink-0 items-center justify-center rounded-full text-sm font-bold",
                    s.status === "done" && "bg-brand-600 text-white",
                    current && "bg-white text-brand-800 ring-2 ring-brand-600",
                    s.status === "later" && "bg-slate-100 text-slate-500",
                  )}
                  aria-hidden
                >
                  {s.status === "done" ? <Check className="size-[18px]" strokeWidth={3} /> : s.n}
                </span>
                <div className="min-w-0 flex-1 basis-56">
                  <p className={cn("flex flex-wrap items-center gap-2 font-semibold", s.status === "later" ? "text-slate-600" : "text-slate-900")}>
                    {s.title}
                    <span className="sr-only">
                      {s.status === "done" ? "(done)" : current ? "(do this now)" : "(later)"}
                    </span>
                    {current && <span className="rounded-full bg-brand-700 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-white">Next</span>}
                    {s.status === "done" && <span className="text-xs font-medium text-brand-700">Done</span>}
                  </p>
                  <p className="mt-0.5 text-sm leading-relaxed text-slate-600">{s.explain}</p>
                </div>
                {current ? (
                  <StepLink href={s.href} className={buttonClass("primary", "md", "w-full sm:w-auto")}>
                    Do this now: {s.action} <ArrowRight />
                  </StepLink>
                ) : (
                  <StepLink href={s.href} className={buttonClass(s.status === "done" ? "ghost" : "outline", "sm", "w-full sm:w-auto")}>
                    {s.status === "done" ? "Open" : s.action}
                  </StepLink>
                )}
              </div>
              {extra[s.key] && <div className="mt-4 sm:pl-13">{extra[s.key]}</div>}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/**
 * Same-page section links ("#payment") are plain anchors: routing them through
 * next/link made the router prefetch the current page and left form actions on
 * this page stuck in "pending" in production builds.
 */
function StepLink({ href, className, children }: { href: string; className: string; children: React.ReactNode }) {
  const hashIndex = href.indexOf("#");
  if (hashIndex >= 0) {
    return (
      <a href={href.slice(hashIndex)} className={className}>
        {children}
      </a>
    );
  }
  return (
    <Link href={href} className={className} prefetch={false}>
      {children}
    </Link>
  );
}

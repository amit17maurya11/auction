import { Check } from "lucide-react";
import { cn } from "@/components/ui/cn";

export const REGISTER_STEPS = ["Sign in", "Pay", "Screenshot", "Details", "Submit"] as const;

/** Horizontal progress stepper for the registration link. `current` = index of the active step. */
export function RegisterStepper({ current, paid = true, dark = false }: { current: number; paid?: boolean; dark?: boolean }) {
  const steps = paid ? REGISTER_STEPS : REGISTER_STEPS.filter((s) => s !== "Pay" && s !== "Screenshot");
  return (
    <ol className="flex items-start" aria-label="Registration progress">
      {steps.map((label, i) => {
        const done = i < current;
        const active = i === current;
        return (
          <li key={label} className="relative flex flex-1 flex-col items-center text-center" aria-current={active ? "step" : undefined}>
            {i > 0 && (
              <span
                className={cn(
                  "absolute right-1/2 top-4 h-0.5 w-full -translate-y-1/2",
                  done || active ? "bg-brand-500" : dark ? "bg-white/15" : "bg-slate-200",
                )}
                aria-hidden
              />
            )}
            <span
              className={cn(
                "relative z-10 flex size-8 items-center justify-center rounded-full text-sm font-bold ring-4",
                done && "bg-brand-500 text-white",
                active && (dark ? "bg-white text-ink-950" : "bg-brand-700 text-white"),
                !done && !active && (dark ? "bg-ink-800 text-slate-400" : "bg-white text-slate-400 ring-slate-100"),
                dark ? "ring-ink-950" : done || active ? "ring-brand-100" : "",
              )}
            >
              {done ? <Check className="size-4" strokeWidth={3} aria-hidden /> : i + 1}
            </span>
            <span
              className={cn(
                "mt-1.5 text-[11px] font-medium leading-tight sm:text-xs",
                active ? (dark ? "text-white" : "text-slate-900") : dark ? "text-slate-400" : "text-slate-500",
              )}
            >
              {label}
              {done && <span className="sr-only"> (done)</span>}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

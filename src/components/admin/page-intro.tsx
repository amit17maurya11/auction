import { cn } from "@/components/ui/cn";

/** One plain sentence at the top of an admin tab: what this page is for and what to do here. */
export function PageIntro({ icon, children, action, className }: { icon?: React.ReactNode; children: React.ReactNode; action?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-brand-100 bg-brand-50/60 px-4 py-3 sm:px-5", className)}>
      <div className="flex min-w-0 items-start gap-3">
        {icon && (
          <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-white text-brand-700 shadow-card [&_svg]:size-4" aria-hidden>
            {icon}
          </span>
        )}
        <p className="text-[15px] leading-relaxed text-slate-700 sm:text-sm">{children}</p>
      </div>
      {action}
    </div>
  );
}

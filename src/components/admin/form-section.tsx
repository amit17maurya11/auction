import { cn } from "@/components/ui/cn";

/**
 * A titled group of fields inside a long settings form.
 * Two-column on large screens (label column + fields), stacked on mobile.
 */
export function FormSection({
  title,
  description,
  icon,
  children,
  className,
  id,
}: {
  id?: string;
  title: string;
  description?: React.ReactNode;
  icon?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section id={id} className={cn("scroll-mt-24 grid gap-x-8 gap-y-4 border-t border-slate-100 py-6 first:border-t-0 first:pt-0 xl:grid-cols-[220px_1fr]", className)}>
      <div className="flex items-start gap-3">
        {icon && (
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700 [&_svg]:size-[18px]" aria-hidden>
            {icon}
          </span>
        )}
        <div>
          <h3 className="text-[15px] font-semibold text-slate-900">{title}</h3>
          {description && <p className="mt-0.5 text-sm leading-5 text-slate-500">{description}</p>}
        </div>
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  );
}

import Image from "next/image";
import Link from "next/link";
import { AlertTriangle, CheckCircle2, ChevronLeft, ChevronRight, Info, Inbox, XCircle } from "lucide-react";
import { cn } from "./cn";
import { initials } from "@/lib/format";

export function PageHeader({
  title,
  description,
  actions,
  eyebrow,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  eyebrow?: React.ReactNode;
}) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {eyebrow && <div className="mb-1.5 text-xs font-semibold uppercase tracking-[0.14em] text-brand-700">{eyebrow}</div>}
        <h1 className="font-display text-3xl font-bold leading-tight tracking-tight text-slate-900 sm:text-4xl">{title}</h1>
        {description && <p className="mt-2 max-w-2xl text-[15px] leading-relaxed text-slate-600">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/** Section title used inside pages (between cards). */
export function SectionTitle({ title, action, className }: { title: React.ReactNode; action?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("mb-4 flex items-end justify-between gap-3", className)}>
      <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900">{title}</h2>
      {action}
    </div>
  );
}

export function StatCard({
  label,
  value,
  hint,
  icon,
  className,
}: {
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  icon?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("rounded-2xl border border-slate-200/80 bg-white p-4 shadow-card sm:p-5", className)}>
      <div className="flex items-center justify-between gap-2">
        <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">{label}</div>
        {icon && (
          <span className="text-slate-400 [&_svg]:size-4" aria-hidden>
            {icon}
          </span>
        )}
      </div>
      <div className="mt-1.5 font-display text-3xl font-bold leading-none tabular-nums text-slate-900">{value}</div>
      {hint && <div className="mt-1.5 text-xs text-slate-500">{hint}</div>}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
  icon,
}: {
  title: string;
  description?: React.ReactNode;
  action?: React.ReactNode;
  /** A lucide icon element, e.g. <Trophy />. */
  icon?: React.ReactNode;
}) {
  const showIcon = icon === undefined || typeof icon !== "string" ? (icon ?? <Inbox />) : <Inbox />;
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white/70 px-6 py-14 text-center">
      <div className="flex size-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-500 [&_svg]:size-6" aria-hidden>
        {showIcon}
      </div>
      <h3 className="mt-4 text-base font-semibold text-slate-900">{title}</h3>
      {description && <p className="mt-1 max-w-md text-sm leading-relaxed text-slate-500">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Avatar({
  src,
  name,
  size = 40,
  className,
}: {
  src?: string | null;
  name: string;
  size?: number;
  className?: string;
}) {
  if (src) {
    return (
      <Image
        src={src}
        alt={name}
        width={size}
        height={size}
        className={cn("shrink-0 rounded-full bg-slate-100 object-cover ring-2 ring-white", className)}
        style={{ width: size, height: size }}
        unoptimized
      />
    );
  }
  return (
    <div
      className={cn(
        "flex shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-brand-100 to-brand-200 font-display font-bold text-brand-800 ring-2 ring-white",
        className,
      )}
      style={{ width: size, height: size, fontSize: Math.max(12, size / 2.6) }}
      aria-label={name}
    >
      {initials(name) || "?"}
    </div>
  );
}

/** Server-rendered pagination using query-string links. */
export function Pagination({
  page,
  pageSize,
  total,
  basePath,
  params = {},
}: {
  page: number;
  pageSize: number;
  total: number;
  basePath: string;
  params?: Record<string, string | undefined>;
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages <= 1) return null;
  const href = (p: number) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => v && k !== "page" && qs.set(k, v));
    qs.set("page", String(p));
    return `${basePath}?${qs.toString()}`;
  };
  const linkCls =
    "inline-flex h-10 items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-700 shadow-sm transition-colors hover:bg-slate-50";
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  return (
    <nav className="mt-8 flex flex-wrap items-center justify-between gap-3 text-sm" aria-label="Pagination">
      <span className="text-slate-500">
        Showing <strong className="font-semibold text-slate-700">{from}–{to}</strong> of {total}
      </span>
      <div className="flex gap-2">
        {page > 1 ? (
          <Link className={linkCls} href={href(page - 1)} rel="prev">
            <ChevronLeft className="size-4" /> Previous
          </Link>
        ) : (
          <span className={cn(linkCls, "pointer-events-none opacity-40")} aria-disabled>
            <ChevronLeft className="size-4" /> Previous
          </span>
        )}
        {page < pages ? (
          <Link className={linkCls} href={href(page + 1)} rel="next">
            Next <ChevronRight className="size-4" />
          </Link>
        ) : (
          <span className={cn(linkCls, "pointer-events-none opacity-40")} aria-disabled>
            Next <ChevronRight className="size-4" />
          </span>
        )}
      </div>
    </nav>
  );
}

export function parsePage(value: string | string[] | undefined) {
  const n = Number(Array.isArray(value) ? value[0] : value);
  return Number.isInteger(n) && n > 0 ? n : 1;
}

const alertStyles = {
  info: { cls: "border-sky-200 bg-sky-50 text-sky-900", icon: Info, iconCls: "text-sky-600" },
  warning: { cls: "border-amber-200 bg-amber-50 text-amber-900", icon: AlertTriangle, iconCls: "text-amber-600" },
  error: { cls: "border-red-200 bg-red-50 text-red-900", icon: XCircle, iconCls: "text-red-600" },
  success: { cls: "border-emerald-200 bg-emerald-50 text-emerald-900", icon: CheckCircle2, iconCls: "text-emerald-600" },
};

export function Alert({ tone = "info", children, className }: { tone?: "info" | "warning" | "error" | "success"; children: React.ReactNode; className?: string }) {
  const s = alertStyles[tone];
  const Icon = s.icon;
  return (
    <div className={cn("flex gap-3 rounded-xl border px-4 py-3 text-sm leading-relaxed", s.cls, className)} role={tone === "error" ? "alert" : "status"}>
      <Icon className={cn("mt-0.5 size-[18px] shrink-0", s.iconCls)} aria-hidden />
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export function Spinner({ className }: { className?: string }) {
  return (
    <span
      className={cn("inline-block size-4 animate-spin rounded-full border-2 border-current border-r-transparent", className)}
      role="status"
      aria-label="Loading"
    />
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-xl bg-slate-200/70", className)} />;
}

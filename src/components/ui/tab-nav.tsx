"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "./cn";

/**
 * Section tabs. On phones the tabs wrap onto extra rows so every tab is
 * always visible (no hidden sideways scrolling); on larger screens they sit
 * in one segmented bar.
 */
export function TabNav({ tabs }: { tabs: { href: string; label: string; exact?: boolean }[] }) {
  const pathname = usePathname();
  return (
    <nav className="mb-8" aria-label="Section">
      <ul className="grid grid-cols-3 gap-1 rounded-xl border border-slate-200 bg-white p-1 shadow-card min-[480px]:grid-cols-4 sm:inline-flex sm:flex-wrap">
        {tabs.map((t) => {
          const active = t.exact ? pathname === t.href : pathname === t.href || pathname.startsWith(t.href + "/");
          return (
            <li key={t.href} className="min-w-0">
              <Link
                href={t.href}
                className={cn(
                  "flex h-10 items-center justify-center truncate rounded-lg px-2 text-sm font-medium transition-colors sm:h-9 sm:px-3.5",
                  active ? "bg-slate-900 text-white shadow-sm" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900",
                )}
                aria-current={active ? "page" : undefined}
              >
                {t.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

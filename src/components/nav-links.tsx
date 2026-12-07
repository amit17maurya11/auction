"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/components/ui/cn";
import type { NavItem } from "./site-header";

/** Desktop main navigation with active-page indicator. */
export function NavLinks({ nav }: { nav: NavItem[] }) {
  const pathname = usePathname();
  return (
    <nav className="hidden flex-1 items-center gap-0.5 lg:flex" aria-label="Main">
      {nav.map((item) => {
        const base = item.href.split("?")[0]!;
        const active = pathname === base || pathname.startsWith(base + "/");
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "relative rounded-lg px-3 py-2 text-sm font-medium transition-colors",
              active ? "text-slate-900" : "text-slate-500 hover:bg-slate-100 hover:text-slate-900",
            )}
          >
            {item.label}
            {active && <span className="absolute inset-x-3 -bottom-[13px] h-0.5 rounded-full bg-brand-600" aria-hidden />}
          </Link>
        );
      })}
    </nav>
  );
}

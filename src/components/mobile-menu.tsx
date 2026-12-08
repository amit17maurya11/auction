"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { LogIn, LogOut, Menu, Settings, X } from "lucide-react";
import { cn } from "@/components/ui/cn";
import type { NavItem } from "./site-header";

export function MobileMenu({ nav, signedIn }: { nav: NavItem[]; signedIn: boolean }) {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const pathname = usePathname();
  // eslint-disable-next-line react-hooks/set-state-in-effect -- portal target only exists after mount
  useEffect(() => setMounted(true), []);
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);
  const item = "flex min-h-12 items-center gap-3 rounded-xl px-4 text-[15px] font-medium";
  return (
    <div className="lg:hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex size-11 items-center justify-center rounded-lg text-slate-700 hover:bg-slate-100"
        aria-expanded={open}
        aria-controls="mobile-menu"
        aria-label={open ? "Close menu" : "Open menu"}
      >
        {open ? <X className="size-6" /> : <Menu className="size-6" />}
      </button>
      {/* Rendered into <body>: the header's backdrop blur would otherwise trap
          this fixed panel inside the 64px header bar (making it invisible). */}
      {open && mounted && createPortal(
        <div id="mobile-menu" className="fixed inset-x-0 bottom-0 top-16 z-50 overflow-y-auto border-t border-slate-200 bg-white px-4 py-4 shadow-lg animate-fade-up lg:hidden">
          <ul className="space-y-1">
            {nav.map((n) => {
              const base = n.href.split("?")[0]!;
              const active = pathname === base || pathname.startsWith(base + "/");
              return (
                <li key={n.href}>
                  <Link href={n.href} className={cn(item, active ? "bg-brand-50 text-brand-800" : "text-slate-700 hover:bg-slate-100")}>
                    {n.label}
                  </Link>
                </li>
              );
            })}
          </ul>
          <div className="mt-4 space-y-1 border-t border-slate-100 pt-4">
            {signedIn ? (
              <>
                <Link href="/settings" className={cn(item, "text-slate-700 hover:bg-slate-100")}>
                  <Settings className="size-5 text-slate-400" /> Account settings
                </Link>
                <form action="/auth/signout" method="post">
                  <button className={cn(item, "w-full text-red-600 hover:bg-red-50")}>
                    <LogOut className="size-5" /> Sign out
                  </button>
                </form>
              </>
            ) : (
              <Link href="/login" className={cn(item, "text-slate-700 hover:bg-slate-100")}>
                <LogIn className="size-5 text-slate-400" /> Sign in
              </Link>
            )}
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}

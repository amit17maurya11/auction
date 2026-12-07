"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, X } from "lucide-react";
import { takeFlash } from "@/lib/flash";

/** Shows the success message carried over a post-action reload. */
export function FlashToast() {
  const [message, setMessage] = useState<string | null>(null);
  useEffect(() => {
    const m = takeFlash();
    if (!m) return;
    setMessage(m);
    const t = setTimeout(() => setMessage(null), 4000);
    return () => clearTimeout(t);
  }, []);
  if (!message) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex justify-center px-4" role="status" aria-live="polite">
      <div className="pointer-events-auto flex max-w-md items-center gap-3 rounded-xl bg-ink-900 px-4 py-3 text-sm font-medium text-white shadow-raised animate-fade-up">
        <CheckCircle2 className="size-5 shrink-0 text-brand-400" aria-hidden />
        <span>{message}</span>
        <button type="button" onClick={() => setMessage(null)} className="ml-1 rounded p-1 text-white/60 hover:text-white" aria-label="Dismiss">
          <X className="size-4" />
        </button>
      </div>
    </div>
  );
}

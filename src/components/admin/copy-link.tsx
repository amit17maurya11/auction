"use client";

import { useState } from "react";
import { Check, Copy, MessageCircle } from "lucide-react";
import { buttonClass } from "@/components/ui/button";

/** Shows a link with Copy + WhatsApp share buttons. */
export function CopyLink({ url, shareText }: { url: string; shareText: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      const el = document.createElement("textarea");
      el.value = url;
      document.body.appendChild(el);
      el.select();
      document.execCommand("copy");
      el.remove();
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }
  return (
    <div className="space-y-2.5">
      <p className="break-all rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 font-mono text-xs leading-5 text-slate-700">{url}</p>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={copy} className={buttonClass("outline", "md")} aria-live="polite">
          {copied ? <Check className="text-brand-700" /> : <Copy />}
          {copied ? "Copied" : "Copy link"}
        </button>
        <a
          href={`https://wa.me/?text=${encodeURIComponent(`${shareText} ${url}`)}`}
          target="_blank"
          rel="noopener noreferrer"
          className={buttonClass("primary", "md", "bg-[#128C4A] shadow-none hover:bg-[#0f7a40] active:bg-[#0c6835]")}
        >
          <MessageCircle /> WhatsApp
        </a>
      </div>
    </div>
  );
}

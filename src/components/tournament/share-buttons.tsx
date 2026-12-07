"use client";

import { useState } from "react";
import { Check, Share2 } from "lucide-react";
import { cn } from "@/components/ui/cn";

const WhatsAppIcon = () => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden>
    <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38a9.9 9.9 0 0 0 4.74 1.21h.01c5.46 0 9.91-4.45 9.91-9.91A9.85 9.85 0 0 0 12.04 2Zm5.8 14.07c-.24.68-1.42 1.31-1.96 1.36-.5.05-1.13.07-1.83-.11a16.7 16.7 0 0 1-1.65-.61c-2.9-1.25-4.8-4.18-4.94-4.37-.14-.2-1.18-1.57-1.18-3s.75-2.13 1.02-2.42c.27-.29.58-.36.78-.36h.56c.18 0 .42-.07.66.5.24.58.82 2 .89 2.14.07.15.12.32.02.51-.1.2-.15.32-.29.49-.15.17-.31.38-.44.51-.15.15-.3.31-.13.6.17.29.76 1.25 1.63 2.03 1.12 1 2.07 1.31 2.36 1.45.29.15.46.12.63-.07.17-.2.73-.85.92-1.14.2-.29.39-.24.66-.15.27.1 1.7.8 1.99.95.29.15.49.22.56.34.07.12.07.7-.17 1.38Z" />
  </svg>
);
const XIcon = () => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden>
    <path d="M17.75 3h3.07l-6.71 7.67L22 21h-6.18l-4.84-6.33L5.44 21H2.37l7.18-8.2L2 3h6.34l4.37 5.78L17.75 3Zm-1.08 16.18h1.7L7.4 4.73H5.57l11.1 14.45Z" />
  </svg>
);
const FacebookIcon = () => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden>
    <path d="M13.5 21v-7.5h2.53l.38-2.94H13.5V8.69c0-.85.24-1.43 1.46-1.43h1.56V4.63a20.9 20.9 0 0 0-2.27-.12c-2.25 0-3.79 1.37-3.79 3.89v2.17H7.92v2.94h2.54V21h3.04Z" />
  </svg>
);

/** WhatsApp / X / Facebook / native share + copy link. */
export function ShareButtons({ url, text, dark = true }: { url: string; text: string; dark?: boolean }) {
  const [copied, setCopied] = useState(false);
  const enc = encodeURIComponent;
  const icon = cn(
    "inline-flex size-10 items-center justify-center rounded-lg transition-colors [&_svg]:size-[18px]",
    dark ? "bg-white/10 text-white ring-1 ring-inset ring-white/15 hover:bg-white/20" : "border border-slate-300 bg-white text-slate-700 shadow-sm hover:bg-slate-50",
  );
  return (
    <div className="flex flex-wrap items-center gap-2">
      <a className={cn(icon, dark ? "hover:bg-[#25D366]/30" : "hover:text-[#128C7E]")} href={`https://wa.me/?text=${enc(`${text} ${url}`)}`} target="_blank" rel="noopener noreferrer" aria-label="Share on WhatsApp" title="WhatsApp">
        <WhatsAppIcon />
      </a>
      <a className={icon} href={`https://twitter.com/intent/tweet?text=${enc(text)}&url=${enc(url)}`} target="_blank" rel="noopener noreferrer" aria-label="Share on X" title="X (Twitter)">
        <XIcon />
      </a>
      <a className={icon} href={`https://www.facebook.com/sharer/sharer.php?u=${enc(url)}`} target="_blank" rel="noopener noreferrer" aria-label="Share on Facebook" title="Facebook">
        <FacebookIcon />
      </a>
      <button
        type="button"
        className={cn(icon, "w-auto gap-1.5 px-3 text-sm font-medium")}
        onClick={async () => {
          if (typeof navigator.share === "function") {
            try {
              await navigator.share({ title: text, url });
              return;
            } catch {
              /* cancelled → fall back to copy */
            }
          }
          await navigator.clipboard.writeText(url);
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        }}
      >
        {copied ? <Check /> : <Share2 />}
        <span aria-live="polite">{copied ? "Link copied" : "Share"}</span>
      </button>
    </div>
  );
}

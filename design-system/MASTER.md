# CricAuction design system (MASTER)

Source of truth for UI. Page-level overrides go in `design-system/pages/<page>.md`.

## Direction
"Stadium": clean light surfaces for work (forms, admin, lists — readable outdoors on phones) +
floodlit dark surfaces (`.surface-stadium`) for heroes, live auction screens and score boards.
Sporty but professional. Mobile-first (most players register on phones).

## Tokens (src/app/globals.css)
| Token | Use |
|---|---|
| `brand-700` (#15803d) | Primary buttons/links (AA on white). `brand-600` for accents/focus, `brand-50/100` tints |
| `gold-400/500` | Trophies, SOLD, highlights, premium accents (`Badge tone="gold"`, `variant="gold"`) |
| `ink-950/900/800` | Dark surfaces; use with `.surface-stadium` (+ optional `.pitch-stripes`) |
| slate scale | Text: 900 headings, 700 body-strong, 600 body, 500 secondary. Never below 500 on white for text |
| red-600 | Destructive / LIVE / outbid |
| `shadow-card` / `shadow-raised` / `shadow-glow` | Resting cards / hover / live-highlight |
| `animate-fade-up`, `animate-pop`, `animate-pulse-ring` | Entrances, bid updates, live dot. Reduced motion is globally respected |

## Type
- `font-display` (Barlow Condensed 600-800): page titles, section titles, big numbers, prices, scores, brand.
- `font-sans` (Inter): everything else. Body 15px on mobile / 14px (sm:text-sm) on desktop, line-height relaxed.
- Numbers: `tabular-nums`. Prices/scores big → `font-display font-bold`.
- Eyebrows: `text-xs font-semibold uppercase tracking-[0.14em] text-brand-700`.

## Components (src/components/ui)
- `Button`/`LinkButton`/`buttonClass(variant,size,extra)` variants: primary, secondary, outline, ghost, danger, light (on dark), gold. Sizes sm (36px), md (44px), lg (48px). `cn()` merges, so extra classes override.
- `Card`, `CardHeader({title, description, action, icon})`, `CardBody`, `CardFooter`. Radius 2xl.
- `PageHeader`, `SectionTitle`, `StatCard({icon})`, `EmptyState({icon: <LucideIcon/>})`, `Alert(tone)`, `Badge(tone)`, `StatusBadge`, `TabNav` (segmented pill), `Pagination`, `Avatar`, `Skeleton`, `Spinner`.
- Inputs 44px tall, visible labels, hint/error under field (`Field error=`).

## Rules
- Icons: lucide-react only, 16px in buttons/badges, 18-20px in headers. **No emoji as UI icons.**
- Touch targets ≥ 44px; spacing on 4/8 rhythm; section gaps 24/32/48.
- Contrast ≥ 4.5:1 for text; focus rings visible (global `:focus-visible`).
- Hover = colour/shadow change only (no layout shift). Transitions 150-200ms.
- Empty, loading (`loading.tsx` skeletons) and error states for every data view.
- Keep existing form field `id`/`name`s, button labels and accessible names stable (E2E tests rely on them).

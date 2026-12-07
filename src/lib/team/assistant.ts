import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Team, Tournament } from "@/lib/types";
import { BATTING_STYLES, BOWLING_STYLES, PLAYING_ROLES, fmtNum, formatMoney } from "@/lib/format";
import { loadPool, loadTeamAnalysis, type PoolRow, type ShortlistRow } from "./data";
import { bestFits, comparablePlayers, playerRating, type SquadAnalysis } from "./squad-analysis";

export const ASSISTANT_MODEL = "claude-opus-5-5";

export interface AssistantContext {
  analysis: SquadAnalysis;
  pool: PoolRow[];
  shortlist: ShortlistRow[];
  fits: ReturnType<typeof bestFits>;
  shortlistFit: { entry: ShortlistRow; available: boolean; fillsGap: boolean; affordable: boolean; rating: number | null; basePrice: number | null }[];
  comparables: { player: PoolRow; similar: PoolRow[] }[];
  squadNames: string[];
}

/** Deterministic analysis of the team's auction position (no AI involved). */
export async function buildAssistantContext(supabase: SupabaseClient, team: Team, tournament: Tournament): Promise<AssistantContext> {
  const [{ squad, shortlist, analysis }, pool] = await Promise.all([
    loadTeamAnalysis(supabase, team, tournament, { includeShortlist: true }),
    loadPool(supabase, tournament),
  ]);
  const poolMap = new Map(pool.map((p) => [p.id, p]));
  const gapRoles = new Set(analysis.gaps.filter((g) => g.needTarget > 0).map((g) => g.role));
  const shortlistFit = shortlist.map((entry) => {
    const p = poolMap.get(entry.player_id);
    return {
      entry,
      available: Boolean(p),
      fillsGap: gapRoles.has(entry.player.playing_role),
      affordable: p ? p.base_price <= analysis.maxBidNow : false,
      rating: p ? playerRating(p.stats, p.playing_role) : null,
      basePrice: p?.base_price ?? null,
    };
  });
  const comparables = shortlist
    .map((s) => poolMap.get(s.player_id))
    .filter((p): p is PoolRow => Boolean(p))
    .slice(0, 5)
    .map((p) => ({ player: p, similar: comparablePlayers(p, pool, 3) as PoolRow[] }));
  return {
    analysis,
    pool,
    shortlist,
    fits: bestFits(pool, analysis, 6),
    shortlistFit,
    comparables,
    squadNames: squad.map((s) => `${s.player.full_name} (${PLAYING_ROLES[s.player.playing_role]}, ${formatMoney(s.price, tournament.currency)})`),
  };
}

/** Rule-based answer used when no ANTHROPIC_API_KEY is configured. */
export function ruleBasedAdvice(ctx: AssistantContext, currency: string) {
  const a = ctx.analysis;
  const lines: string[] = [];
  lines.push(
    `Position: ${a.total} players signed, ${formatMoney(a.remaining, currency)} remaining, max bid right now ${formatMoney(a.maxBidNow, currency)}. ${a.slotsToMin} more needed for the minimum squad, ${a.slotsToMax} slots open.`,
  );
  const needs = a.gaps.filter((g) => g.needTarget > 0);
  lines.push(
    needs.length
      ? `Roles still needed: ${needs.map((g) => `${g.needTarget} ${PLAYING_ROLES[g.role].toLowerCase()}${g.needMin > 0 ? ` (${g.needMin} to reach minimum)` : ""}`).join(", ")}.`
      : "All role targets are met.",
  );
  if (a.budgetPlan.length) {
    lines.push(`Budget split: ${a.budgetPlan.map((b) => `${PLAYING_ROLES[b.role]} ≈ ${formatMoney(b.suggested, currency)} for ${b.slots}`).join("; ")}.`);
  }
  if (ctx.fits.length) {
    lines.push(
      `Best available fits: ${ctx.fits
        .map((f) => `${f.player.full_name} (${PLAYING_ROLES[f.player.playing_role]}, base ${formatMoney(f.player.base_price, currency)}, rating ${f.rating.toFixed(0)})`)
        .join("; ")}.`,
    );
  }
  const goodShort = ctx.shortlistFit.filter((s) => s.available && s.fillsGap && s.affordable);
  if (goodShort.length) lines.push(`Shortlisted players who fit your needs and budget: ${goodShort.map((s) => s.entry.player.full_name).join(", ")}.`);
  for (const r of a.recommendations.filter((r) => r.level === "critical" || r.level === "warning")) lines.push(`• ${r.text}`);
  return lines.join("\n");
}

function playerLine(p: PoolRow, currency: string) {
  const s = p.stats;
  return [
    p.full_name,
    PLAYING_ROLES[p.playing_role],
    BATTING_STYLES[p.batting_style],
    p.bowling_style !== "none" ? BOWLING_STYLES[p.bowling_style] : null,
    `base ${formatMoney(p.base_price, currency)}`,
    s
      ? `M ${s.matches}, runs ${s.runs}, avg ${fmtNum(s.batting_average)}, SR ${fmtNum(s.strike_rate)}, wkts ${s.wickets}, econ ${fmtNum(s.economy)}, ct ${s.catches}, POTM ${s.player_of_match_awards}`
      : "no verified stats",
    `rating ${playerRating(s, p.playing_role)?.toFixed(0) ?? "n/a"}`,
    p.player.is_verified ? "verified" : "unverified",
  ]
    .filter(Boolean)
    .join(" | ");
}

/** Compact, factual context block for the model. */
export function contextForModel(ctx: AssistantContext, team: Team, tournament: Tournament) {
  const a = ctx.analysis;
  const cur = tournament.currency;
  const poolSorted = [...ctx.pool]
    .sort((x, y) => (playerRating(y.stats, y.playing_role) ?? 0) - (playerRating(x.stats, x.playing_role) ?? 0))
    .slice(0, 60);
  return [
    `Team: ${team.name} — tournament ${tournament.name} (${tournament.format}). Currency ${cur}.`,
    `Squad rules: min ${tournament.min_squad_size}, max ${tournament.max_squad_size} players; minimum base price ${formatMoney(tournament.min_base_price, cur)}.`,
    `Budget: total ${formatMoney(team.budget, cur)}, remaining ${formatMoney(a.remaining, cur)}, reserve for minimum squad ${formatMoney(a.reserve, cur)}, max allowed bid now ${formatMoney(a.maxBidNow, cur)}.`,
    `Squad (${a.total}): ${ctx.squadNames.join("; ") || "none yet"}.`,
    `Role targets (have/min/target): ${a.gaps.map((g) => `${PLAYING_ROLES[g.role]} ${g.have}/${g.min}/${g.target}`).join(", ")}${a.usingDefaultTargets ? " (default targets)" : ""}.`,
    `Balance: pace ${a.pace}, spin ${a.spin}, left-handers ${a.leftHanders}, bowling options ${a.bowlingOptions}.`,
    `Rule-based flags: ${a.recommendations.map((r) => r.text).join(" ")}`,
    `Shortlist (${ctx.shortlist.length}): ${
      ctx.shortlistFit
        .map(
          (s) =>
            `${s.entry.player.full_name} [${PLAYING_ROLES[s.entry.player.playing_role]}; ${s.available ? `available, base ${formatMoney(s.basePrice, cur)}` : "no longer available"}; priority ${s.entry.priority}; planned max ${s.entry.max_bid ? formatMoney(s.entry.max_bid, cur) : "none"}; ${s.entry.in_desired_squad ? "desired squad" : "watching"}${s.entry.note ? `; note: ${s.entry.note.slice(0, 200)}` : ""}]`,
        )
        .join("; ") || "empty"
    }.`,
    `Available pool: ${ctx.pool.length} players. Top ${poolSorted.length} by rating:`,
    ...poolSorted.map((p) => `- ${playerLine(p, cur)}`),
  ].join("\n");
}

const SYSTEM = `You are the Auction Intelligence Assistant for a cricket team owner preparing for or taking part in a player auction.
You give advice only. You cannot place, schedule or automate bids, and you must never claim to have done so; every bidding decision stays with the team owner.
Base your advice strictly on the team data provided (squad, budget, role targets, shortlist, available pool and verified statistics). If data is missing (for example, players without verified stats), say so instead of guessing.
Cover, as relevant to the question: which roles the team still needs, how to distribute the remaining budget across those roles, which available players have comparable statistics, and which shortlisted players fit the strategy and budget.
Respect the max allowed bid and the reserve needed to complete the minimum squad.
Write concise plain text: short paragraphs and "-" bullet lists, no markdown headings or tables. Keep it under about 350 words.`;

export type AdviceResult = { ok: true; text: string; model: string } | { ok: false; error: string };

export async function askClaude(
  contextText: string,
  question: string,
  history: { question: string; answer: string }[],
): Promise<AdviceResult> {
  const client = new Anthropic();
  const messages: Anthropic.Beta.Messages.BetaMessageParam[] = [];
  for (const h of history) {
    messages.push({ role: "user", content: h.question });
    messages.push({ role: "assistant", content: h.answer });
  }
  messages.push({ role: "user", content: `Current team data:\n${contextText}\n\nQuestion: ${question}` });
  try {
    const response = await client.beta.messages.create(
      {
        model: ASSISTANT_MODEL,
        max_tokens: 16000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        output_config: { effort: "medium" },
        system: SYSTEM,
        messages,
      },
      { timeout: 120_000 },
    );
    if (response.stop_reason === "refusal") {
      return { ok: false, error: "The assistant could not answer that question. Try rephrasing it around your squad and budget." };
    }
    const text = response.content
      .filter((b): b is Anthropic.Beta.Messages.BetaTextBlock => b.type === "text")
      .map((b) => b.text)
      .join("\n")
      .trim();
    if (!text) return { ok: false, error: "The assistant returned an empty answer. Please try again." };
    return { ok: true, text, model: response.model };
  } catch (err) {
    if (err instanceof Anthropic.RateLimitError) return { ok: false, error: "The AI service is busy. Please try again in a minute." };
    if (err instanceof Anthropic.AuthenticationError) return { ok: false, error: "The AI service is not configured correctly (invalid API key)." };
    if (err instanceof Anthropic.APIConnectionError) return { ok: false, error: "Could not reach the AI service. Check the server's network connection." };
    if (err instanceof Anthropic.APIError) return { ok: false, error: `AI service error (${err.status ?? "unknown"}). Please try again.` };
    throw err;
  }
}

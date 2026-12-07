"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "@/lib/revalidate";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { dbError, fail, str, type ActionResult } from "@/lib/actions";
import { fetchCareerStatsMap } from "@/lib/queries";
import { playerRating } from "@/lib/team/squad-analysis";
import { botTeams, compactStats, generateSamplePlayers, shuffleLots } from "@/lib/team/simulator";
import type { Player, Tournament } from "@/lib/types";

const schema = z
  .object({
    name: z.string().trim().min(2, "Name the session").max(80),
    pool: z.string().min(1, "Choose a player pool"),
    my_team: z.string().trim().min(2, "Name your team").max(40),
    num_teams: z.coerce.number().int().min(2, "At least 2 teams").max(12, "At most 12 teams"),
    budget: z.coerce.number().int().positive("Budget must be positive").max(1e11),
    min_squad: z.coerce.number().int().min(1).max(30),
    max_squad: z.coerce.number().int().min(1).max(30),
    increment: z.coerce.number().int().positive("Increment must be positive"),
    base_price: z.coerce.number().int().positive("Base price must be positive"),
    aggression: z.coerce.number().min(0.1).max(1),
  })
  .refine((v) => v.max_squad >= v.min_squad, { message: "Max squad must be at least the min squad" })
  .refine((v) => v.budget >= v.min_squad * v.base_price, { message: "Budget is too small to fill the minimum squad at the base price" });

export async function createSimulation(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const { supabase, user } = await requireUser("/simulator");
  const parsed = schema.safeParse({
    name: str(form, "name"),
    pool: str(form, "pool"),
    my_team: str(form, "my_team"),
    num_teams: str(form, "num_teams"),
    budget: str(form, "budget"),
    min_squad: str(form, "min_squad"),
    max_squad: str(form, "max_squad"),
    increment: str(form, "increment"),
    base_price: str(form, "base_price"),
    aggression: str(form, "aggression"),
  });
  if (!parsed.success) return fail(parsed.error.issues[0]!.message);
  const v = parsed.data;
  const seed = `${user.id}:${Date.now()}`;

  type Row = ReturnType<typeof generateSamplePlayers>[number];
  let rows: Row[];
  let tournamentId: string | null = null;
  if (v.pool === "sample") {
    const count = Math.min(150, Math.max(v.num_teams * v.max_squad + 10, Math.ceil(v.num_teams * v.max_squad * 1.3)));
    rows = generateSamplePlayers(count, v.base_price, seed);
  } else {
    const tid = z.string().uuid().safeParse(v.pool);
    if (!tid.success) return fail("Choose a valid tournament pool.");
    const { data: t } = await supabase.from("tournaments").select("*").eq("id", tid.data).maybeSingle<Tournament>();
    if (!t) return fail("Tournament not found.");
    tournamentId = t.id;
    const { data: regs, error } = await supabase
      .from("registrations")
      .select("base_price, player:players(*)")
      .eq("tournament_id", t.id)
      .eq("status", "approved")
      .limit(500);
    if (error) return fail(dbError(error));
    const list = ((regs as unknown as { base_price: number | null; player: Player | null }[]) ?? []).filter((r) => r.player);
    if (list.length < v.num_teams) return fail("This tournament doesn't have enough approved players to simulate yet.");
    const stats = await fetchCareerStatsMap(supabase, list.map((r) => r.player!.id));
    rows = shuffleLots(
      list.map((r) => {
        const p = r.player!;
        const st = stats.get(p.id);
        return {
          source_player_id: p.id,
          name: p.full_name,
          playing_role: p.playing_role,
          batting_style: p.batting_style,
          bowling_style: p.bowling_style,
          base_price: r.base_price ?? t.min_base_price,
          rating: playerRating(st, p.playing_role) ?? 40,
          stats: compactStats(st),
          lot_order: 0,
        };
      }),
      seed,
    );
  }

  const { data: session, error: sErr } = await supabase
    .from("sim_sessions")
    .insert({
      owner_id: user.id,
      name: v.name,
      source: v.pool === "sample" ? "sample" : "tournament_pool",
      source_tournament_id: tournamentId,
      budget: v.budget,
      min_squad_size: v.min_squad,
      max_squad_size: v.max_squad,
      bid_increment: v.increment,
      num_teams: v.num_teams,
      bot_aggression: v.aggression,
    })
    .select("id")
    .single();
  if (sErr || !session) return fail(dbError(sErr, "Could not create the session"));

  const teams = [
    { session_id: session.id, name: v.my_team, is_user: true, budget: v.budget, strategy: "balanced" },
    ...botTeams(v.num_teams - 1, seed).map((b) => ({ session_id: session.id, name: b.name, is_user: false, budget: v.budget, strategy: b.strategy })),
  ];
  const { data: insertedTeams, error: tErr } = await supabase.from("sim_teams").insert(teams).select("id, is_user");
  const { error: pErr } = await supabase.from("sim_players").insert(rows.map((r) => ({ ...r, session_id: session.id })));
  if (tErr || pErr || !insertedTeams) {
    await supabase.from("sim_sessions").delete().eq("id", session.id);
    return fail(dbError(tErr ?? pErr, "Could not set up the simulation"));
  }
  const mine = (insertedTeams as { id: string; is_user: boolean }[]).find((t) => t.is_user);
  await supabase.from("sim_sessions").update({ user_team_id: mine?.id }).eq("id", session.id);
  revalidatePath("/simulator");
  redirect(`/simulator/${session.id}`);
}

export async function deleteSimulation(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const { supabase } = await requireUser("/simulator");
  const id = z.string().uuid().safeParse(str(form, "id"));
  if (!id.success) return fail("Invalid session.");
  const { error } = await supabase.from("sim_sessions").delete().eq("id", id.data);
  if (error) return fail(dbError(error));
  revalidatePath("/simulator");
  redirect("/simulator");
}

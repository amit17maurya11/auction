"use server";

import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { dbError, fail, ok, type ActionResult } from "@/lib/actions";

const schema = z.object({
  lotId: z.string().uuid(),
  teamId: z.string().uuid(),
  amount: z.number().int("Bid must be a whole amount").positive("Bid must be positive").max(1e12),
});

/** Places a bid through the place_bid RPC (all rules are enforced in the database). */
export async function placeBid(input: { lotId: string; teamId: string; amount: number }): Promise<ActionResult> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]!.message);
  const { supabase } = await requireUser();
  const { error } = await supabase.rpc("place_bid", {
    p_lot: parsed.data.lotId,
    p_team: parsed.data.teamId,
    p_amount: parsed.data.amount,
  });
  if (error) return fail(dbError(error, "Bid failed"));
  return ok("Bid placed.");
}

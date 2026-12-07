import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import type { Player, Registration, RegistrationDetails, Tournament } from "@/lib/types";
import { BATTING_STYLES, BOWLING_STYLES, PLAYING_ROLES, REGISTRATION_STATUS } from "@/lib/format";

/** CSV of every registration in a tournament (tournament admins only; RLS enforces it). */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: isAdmin } = await supabase.rpc("is_tournament_admin", { p_tournament: id });
  if (!isAdmin) return new NextResponse("Not found", { status: 404 });
  const { data: t } = await supabase.from("tournaments").select("*").eq("id", id).single<Tournament>();
  const { data: regs } = await supabase
    .from("registrations")
    .select("*, players!inner(*)")
    .eq("tournament_id", id)
    .order("created_at", { ascending: true })
    .limit(5000);
  const rows = (regs as unknown as (Registration & { players: Player })[]) ?? [];
  const { data: det } = await supabase.from("registration_details").select("*").eq("tournament_id", id).limit(5000);
  const details = new Map(((det as RegistrationDetails[]) ?? []).map((d) => [d.registration_id, d]));

  const header = ["Player ID", "Name", "Status", "Mobile", "Date of birth", "Role", "Batting", "Bowling", "City", "Jersey name", "Jersey number", "Jersey size", "Base price", "UTR / reference", "Registered at"];
  const esc = (v: unknown) => {
    const s = v === null || v === undefined ? "" : String(v);
    // neutralise spreadsheet formulas and quote
    const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
    return `"${safe.replace(/"/g, '""')}"`;
  };
  const lines = [header.map(esc).join(",")];
  for (const r of rows) {
    const p = r.players;
    const d = details.get(r.id);
    lines.push(
      [
        p.player_code,
        p.full_name,
        REGISTRATION_STATUS[r.status],
        d?.mobile,
        d?.date_of_birth,
        PLAYING_ROLES[p.playing_role],
        BATTING_STYLES[p.batting_style],
        BOWLING_STYLES[p.bowling_style],
        p.city,
        d?.jersey_name,
        d?.jersey_number,
        d?.jersey_size,
        r.base_price,
        r.payment_reference,
        new Date(r.created_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }),
      ]
        .map(esc)
        .join(","),
    );
  }
  const filename = `${t?.slug ?? "tournament"}-registrations.csv`;
  return new NextResponse("﻿" + lines.join("\r\n"), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${filename}"` },
  });
}

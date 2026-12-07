import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { addToShortlist } from "@/app/teams/[teamId]/actions";
import { Check, Plus, Star } from "lucide-react";

/** "Shortlist" + "Desired squad" quick-add buttons for a player. */
export function ShortlistButtons({
  teamId,
  playerId,
  shortlisted,
  desired,
}: {
  teamId: string;
  playerId: string;
  shortlisted: boolean;
  desired: boolean;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {!shortlisted && (
        <ActionForm action={addToShortlist}>
          <input type="hidden" name="team_id" value={teamId} />
          <input type="hidden" name="player_id" value={playerId} />
          <SubmitButton size="sm" variant="outline">
            <Star aria-hidden /> Shortlist
          </SubmitButton>
        </ActionForm>
      )}
      {!desired ? (
        <ActionForm action={addToShortlist}>
          <input type="hidden" name="team_id" value={teamId} />
          <input type="hidden" name="player_id" value={playerId} />
          <input type="hidden" name="desired" value="true" />
          <SubmitButton size="sm">
            <Plus aria-hidden /> Desired squad
          </SubmitButton>
        </ActionForm>
      ) : (
        <span className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-brand-50 px-3 text-xs font-semibold text-brand-800 ring-1 ring-inset ring-brand-200">
          <Check className="size-3.5" aria-hidden /> In desired squad
        </span>
      )}
      {shortlisted && !desired && (
        <span className="inline-flex h-9 items-center gap-1.5 text-xs font-medium text-gold-600">
          <Star className="size-3.5 fill-gold-400 text-gold-500" aria-hidden /> Shortlisted
        </span>
      )}
    </div>
  );
}

"use client";

import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { Textarea } from "@/components/ui/form";
import { askAssistant } from "@/app/teams/[teamId]/assistant/actions";
import { Send, Sparkles } from "lucide-react";

const SUGGESTIONS = [
  "Which player roles do we still need, and in what order should we fill them?",
  "How should we split our remaining budget across the roles we still need?",
  "Which shortlisted players best fit our strategy and budget?",
  "Who are cheaper alternatives with comparable statistics to our top shortlisted players?",
];

export function AssistantForm({ teamId }: { teamId: string }) {
  const fieldId = `assistant-q-${teamId}`;
  return (
    <ActionForm action={askAssistant} resetOnSuccess className="space-y-3">
      <input type="hidden" name="team_id" value={teamId} />
      <div className="flex flex-wrap gap-2">
        {SUGGESTIONS.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => {
              const el = document.getElementById(fieldId) as HTMLTextAreaElement | null;
              if (el) {
                el.value = s;
                el.focus();
              }
            }}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-left text-xs font-medium text-slate-700 shadow-sm transition-colors hover:border-brand-300 hover:bg-brand-50 hover:text-brand-800"
          >
            <Sparkles className="size-3.5 shrink-0 text-brand-600" aria-hidden />
            {s}
          </button>
        ))}
      </div>
      <Textarea
        id={fieldId}
        name="question"
        required
        minLength={3}
        maxLength={2000}
        placeholder="Ask about your squad, budget or players…"
        aria-label="Question"
        className="min-h-28"
      />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-slate-500">Suggestions only — you always place bids yourself.</p>
        <SubmitButton pendingText="Analysing…">
          <Send aria-hidden /> Ask
        </SubmitButton>
      </div>
    </ActionForm>
  );
}

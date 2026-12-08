import { ChevronDown, Settings2 } from "lucide-react";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/form";

const FORMATS = ["T20", "T10", "ODI (50 overs)", "Box cricket", "Tennis ball", "Test", "Other"];

/**
 * Short "create tournament" form: only the essentials in plain words.
 * Everything else lives under a collapsed "More settings" with defaults filled in
 * (inputs inside a closed <details> are still submitted).
 */
export function NewTournamentFields() {
  return (
    <div className="space-y-5">
      <Field label="Tournament name" htmlFor="name">
        <Input id="name" name="name" required minLength={3} maxLength={120} placeholder="Ketkipada Premier League 2027" autoFocus />
      </Field>
      <Field label="Short link name (optional)" htmlFor="slug" hint="Players will use a link like …/register/kpl-2027. Leave empty and we make it from the name.">
        <Input id="slug" name="slug" maxLength={60} placeholder="kpl-2027" autoCapitalize="none" spellCheck={false} />
      </Field>
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        <Field label="City / village" htmlFor="city">
          <Input id="city" name="city" maxLength={80} placeholder="Ketkipada" />
        </Field>
        <Field label="Ground / venue" htmlFor="venue">
          <Input id="venue" name="venue" maxLength={120} placeholder="Village ground" />
        </Field>
        <Field label="Start date" htmlFor="start_date">
          <Input id="start_date" name="start_date" type="date" />
        </Field>
        <Field label="End date" htmlFor="end_date">
          <Input id="end_date" name="end_date" type="date" />
        </Field>
      </div>
      <Field label="Registration fee (₹)" htmlFor="registration_fee" hint="What each player pays to register. Type 0 if registration is free.">
        <Input id="registration_fee" name="registration_fee" type="number" min={0} step={1} inputMode="numeric" defaultValue={0} required />
      </Field>

      <details className="group rounded-xl border border-slate-200 bg-slate-50/60">
        <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 text-sm font-semibold text-slate-800 [&::-webkit-details-marker]:hidden">
          <span className="flex items-center gap-2">
            <Settings2 className="size-4 text-slate-500" aria-hidden /> More settings (optional)
          </span>
          <ChevronDown className="size-4 text-slate-500 transition-transform group-open:rotate-180" aria-hidden />
        </summary>
        <div className="grid gap-5 border-t border-slate-200 p-4 sm:grid-cols-2">
          <p className="text-sm text-slate-500 sm:col-span-2">These already have sensible values. You can change them any time later in Settings.</p>
          <Field label="Format" htmlFor="format">
            <Select id="format" name="format" defaultValue="T20">
              {FORMATS.map((f) => (
                <option key={f}>{f}</option>
              ))}
            </Select>
          </Field>
          <Field label="Currency" htmlFor="currency">
            <Input id="currency" name="currency" defaultValue="INR" maxLength={3} className="uppercase" />
          </Field>
          <Field label="Team purse (money each team can spend)" htmlFor="team_budget">
            <Input id="team_budget" name="team_budget" type="number" min={1} step={1} inputMode="numeric" defaultValue={1000000} />
          </Field>
          <Field label="Minimum base price per player" htmlFor="min_base_price">
            <Input id="min_base_price" name="min_base_price" type="number" min={0} step={1} inputMode="numeric" defaultValue={10000} />
          </Field>
          <Field label="Minimum players per team" htmlFor="min_squad_size">
            <Input id="min_squad_size" name="min_squad_size" type="number" min={1} max={40} inputMode="numeric" defaultValue={11} />
          </Field>
          <Field label="Maximum players per team" htmlFor="max_squad_size">
            <Input id="max_squad_size" name="max_squad_size" type="number" min={1} max={40} inputMode="numeric" defaultValue={16} />
          </Field>
          <Field label="Description" htmlFor="description" className="sm:col-span-2">
            <Textarea id="description" name="description" maxLength={4000} rows={3} placeholder="Rules, prizes, contact number…" />
          </Field>
          <div className="sm:col-span-2">
            <Checkbox name="is_public" defaultChecked label="Show this tournament publicly once it's out of draft" />
          </div>
        </div>
      </details>
    </div>
  );
}

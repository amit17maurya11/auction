import { CalendarDays, Eye, IndianRupee, Trophy, Wallet } from "lucide-react";
import type { Tournament } from "@/lib/types";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/form";
import { FormSection } from "./form-section";

const FORMATS = ["T20", "T10", "ODI (50 overs)", "Box cricket", "Tennis ball", "Test", "Other"];

/**
 * Shared input set for creating/editing a tournament, grouped into sections.
 * `bannerSlot` renders inside Basics, `paymentSlot` inside Payment (e.g. UPI QR upload).
 */
export function TournamentFields({
  t,
  bannerSlot,
  paymentSlot,
}: {
  t?: Partial<Tournament>;
  bannerSlot?: React.ReactNode;
  paymentSlot?: React.ReactNode;
}) {
  return (
    <div>
      <FormSection id="basics" title="Basics" description="Name, link and format shown to players and the public." icon={<Trophy />}>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {bannerSlot && <div className="sm:col-span-2">{bannerSlot}</div>}
          <Field label="Tournament name" htmlFor="name" className="sm:col-span-2">
            <Input id="name" name="name" defaultValue={t?.name} required minLength={3} maxLength={120} placeholder="Ketkipada Premier League 2027" />
          </Field>
          <Field
            label="Short link name"
            htmlFor="slug"
            hint="Used in links like /register/kpl-2027. Small letters, numbers and dashes — anything else is fixed automatically. Leave blank to use the name."
          >
            <Input id="slug" name="slug" defaultValue={t?.slug} maxLength={60} placeholder="kpl-2027" autoCapitalize="none" spellCheck={false} />
          </Field>
          <Field label="Format" htmlFor="format">
            <Select id="format" name="format" defaultValue={t?.format ?? "T20"}>
              {[...new Set([...(t?.format ? [t.format] : []), ...FORMATS])].map((f) => (
                <option key={f}>{f}</option>
              ))}
            </Select>
          </Field>
          <Field label="Description" htmlFor="description" className="sm:col-span-2" hint="Rules, prizes, contact — shown on the public tournament page.">
            <Textarea id="description" name="description" defaultValue={t?.description ?? ""} maxLength={4000} rows={4} />
          </Field>
        </div>
      </FormSection>

      <FormSection id="details" title="Dates & venue" description="Where and when the matches are played." icon={<CalendarDays />}>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="City" htmlFor="city">
            <Input id="city" name="city" defaultValue={t?.city ?? ""} maxLength={80} placeholder="Ketkipada" />
          </Field>
          <Field label="Venue" htmlFor="venue">
            <Input id="venue" name="venue" defaultValue={t?.venue ?? ""} maxLength={120} placeholder="Village ground" />
          </Field>
          <Field label="Start date" htmlFor="start_date">
            <Input id="start_date" name="start_date" type="date" defaultValue={t?.start_date ?? ""} />
          </Field>
          <Field label="End date" htmlFor="end_date">
            <Input id="end_date" name="end_date" type="date" defaultValue={t?.end_date ?? ""} />
          </Field>
        </div>
      </FormSection>

      <FormSection id="rules" title="Money & squad rules" description="Every team gets the same purse. Bids are checked against these limits." icon={<Wallet />}>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Team purse (budget)" htmlFor="team_budget">
            <Input id="team_budget" name="team_budget" type="number" min={1} step={1} inputMode="numeric" defaultValue={t?.team_budget ?? 1000000} required />
          </Field>
          <Field label="Minimum base price" htmlFor="min_base_price">
            <Input id="min_base_price" name="min_base_price" type="number" min={0} step={1} inputMode="numeric" defaultValue={t?.min_base_price ?? 10000} required />
          </Field>
          <Field label="Minimum squad size" htmlFor="min_squad_size">
            <Input id="min_squad_size" name="min_squad_size" type="number" min={1} max={40} inputMode="numeric" defaultValue={t?.min_squad_size ?? 11} required />
          </Field>
          <Field label="Maximum squad size" htmlFor="max_squad_size">
            <Input id="max_squad_size" name="max_squad_size" type="number" min={1} max={40} inputMode="numeric" defaultValue={t?.max_squad_size ?? 16} required />
          </Field>
          <Field label="Currency" htmlFor="currency" hint="3-letter code, e.g. INR.">
            <Input id="currency" name="currency" defaultValue={t?.currency ?? "INR"} maxLength={3} required className="uppercase" />
          </Field>
        </div>
      </FormSection>

      <FormSection id="payment" title="Payment" description="What players pay to register, and how." icon={<IndianRupee />}>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Registration fee" htmlFor="registration_fee" hint="0 for free registration.">
            <Input id="registration_fee" name="registration_fee" type="number" min={0} step={1} inputMode="numeric" defaultValue={t?.registration_fee ?? 0} required />
          </Field>
          <Field
            label="Payment instructions"
            htmlFor="payment_instructions"
            className="sm:col-span-2"
            hint="Shown to players who must pay — UPI ID, account name, exact amount."
          >
            <Textarea
              id="payment_instructions"
              name="payment_instructions"
              defaultValue={t?.payment_instructions ?? ""}
              maxLength={2000}
              rows={3}
              placeholder={"UPI ID: yourname@upi\nPay exactly ₹300 and keep the screenshot."}
            />
          </Field>
          {paymentSlot && <div className="sm:col-span-2">{paymentSlot}</div>}
        </div>
      </FormSection>

      <FormSection id="visibility" title="Visibility" description="Draft tournaments are always hidden from the public." icon={<Eye />}>
        <Checkbox name="is_public" defaultChecked={t?.is_public ?? true} label="Public tournament — listed and visible to everyone once out of draft" />
      </FormSection>
    </div>
  );
}

import type { Player, RegistrationDetails } from "@/lib/types";
import { BATTING_STYLES, BOWLING_STYLES, PLAYING_ROLES } from "@/lib/format";
import { Field, Input, Options, Select } from "@/components/ui/form";

const SIZES = ["XS", "S", "M", "L", "XL", "XXL", "XXXL"];

/**
 * Player details an organiser can add or edit for an entry.
 * `idPrefix` keeps input ids unique when several forms are on one page.
 */
export function PlayerFields({
  idPrefix,
  player,
  details,
  basePrice,
}: {
  idPrefix: string;
  player?: Pick<Player, "full_name" | "city" | "playing_role" | "batting_style" | "bowling_style"> | null;
  details?: Pick<RegistrationDetails, "mobile" | "age" | "jersey_name" | "jersey_number" | "jersey_size"> | null;
  basePrice?: number | null;
}) {
  const id = (k: string) => `${idPrefix}-${k}`;
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <Field label="Full name" htmlFor={id("name")}>
        <Input id={id("name")} name="full_name" required minLength={2} maxLength={80} defaultValue={player?.full_name ?? ""} />
      </Field>
      <Field label="Mobile number" htmlFor={id("mobile")}>
        <Input id={id("mobile")} name="mobile" type="tel" inputMode="tel" required defaultValue={details?.mobile ?? ""} />
      </Field>
      <Field label="Age" htmlFor={id("age")}>
        <Input id={id("age")} name="age" type="number" min={5} max={80} inputMode="numeric" required defaultValue={details?.age ?? ""} />
      </Field>
      <Field label="Playing role" htmlFor={id("role")}>
        <Select id={id("role")} name="playing_role" required defaultValue={player?.playing_role ?? ""}>
          <Options map={PLAYING_ROLES} includeEmpty="Choose role" />
        </Select>
      </Field>
      <Field label="Batting style" htmlFor={id("bat")}>
        <Select id={id("bat")} name="batting_style" defaultValue={player?.batting_style ?? "right_hand"}>
          <Options map={BATTING_STYLES} />
        </Select>
      </Field>
      <Field label="Bowling style" htmlFor={id("bowl")}>
        <Select id={id("bowl")} name="bowling_style" defaultValue={player?.bowling_style ?? "none"}>
          <Options map={BOWLING_STYLES} />
        </Select>
      </Field>
      <Field label="Village / city (optional)" htmlFor={id("city")}>
        <Input id={id("city")} name="city" maxLength={60} defaultValue={player?.city ?? ""} />
      </Field>
      <Field label="Name on jersey" htmlFor={id("jname")}>
        <Input id={id("jname")} name="jersey_name" required maxLength={20} className="uppercase" defaultValue={details?.jersey_name ?? ""} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Jersey no." htmlFor={id("jno")}>
          <Input id={id("jno")} name="jersey_number" type="number" min={0} max={999} inputMode="numeric" required defaultValue={details?.jersey_number ?? ""} />
        </Field>
        <Field label="Size" htmlFor={id("jsize")}>
          <Select id={id("jsize")} name="jersey_size" required defaultValue={details?.jersey_size ?? ""}>
            <option value="">Size</option>
            {SIZES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <Field label="Auction base price (₹)" htmlFor={id("base")} hint="Leave empty to keep the tournament's minimum.">
        <Input id={id("base")} name="base_price" type="number" min={0} step={1} inputMode="numeric" defaultValue={basePrice ?? ""} />
      </Field>
    </div>
  );
}

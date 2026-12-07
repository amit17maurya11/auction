import { formatMoney } from "./format";
import type { RegistrationStatus } from "./types";

/** wa.me link to an Indian (or international) mobile number with a pre-filled message. */
export function waLink(mobile: string, text: string) {
  let digits = mobile.replace(/\D/g, "");
  if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  if (digits.length === 10) digits = `91${digits}`;
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

const first = (name: string) => name.trim().split(/\s+/)[0] || name;

type T = { name: string; currency: string; registration_fee: number };

/** Message for the player based on where their registration is now. */
export function registrationMessage(
  status: RegistrationStatus,
  playerName: string,
  t: T,
  opts: { link: string; basePrice?: number | null; reason?: string | null },
) {
  const hi = `Hi ${first(playerName)},`;
  switch (status) {
    case "pending_payment":
      return `${hi} please complete your ${t.name} registration by paying ${formatMoney(t.registration_fee, t.currency)} and uploading the screenshot here: ${opts.link}`;
    case "payment_submitted":
      return `${hi} we received your registration for ${t.name} 👍 We'll check your payment and confirm soon.\n\nStatus: ${opts.link}`;
    case "payment_verified":
      return `✅ ${hi} your payment for ${t.name} is verified. We'll approve you for the auction soon.\n\nStatus: ${opts.link}`;
    case "approved":
      return `🏏 ${hi} you're approved for ${t.name}! You're in the auction pool${opts.basePrice != null ? ` with a base price of ${formatMoney(opts.basePrice, t.currency)}` : ""}.\n\nFollow your status and the live auction: ${opts.link}`;
    case "rejected":
      return `${hi} your registration for ${t.name} was not approved${opts.reason ? `: ${opts.reason}` : "."} Please correct it and submit again: ${opts.link}`;
    default:
      return `${hi} about your ${t.name} registration: ${opts.link}`;
  }
}

export function soldMessage(playerName: string, teamName: string, price: number, t: { name: string; currency: string }, link: string) {
  return `🎉 Hi ${first(playerName)}, you've been SOLD to *${teamName}* for *${formatMoney(price, t.currency)}* in the ${t.name} auction! Congratulations 🏏\n\n${link}`;
}

export function unsoldMessage(playerName: string, t: { name: string }, link: string) {
  return `Hi ${first(playerName)}, you were not picked in this round of the ${t.name} auction. Unsold players may be brought back later in the auction.\n\n${link}`;
}

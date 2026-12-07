/** Standard return shape for server actions used with <ActionForm>. */
export type ActionResult = { ok: true; message?: string; data?: unknown } | { ok: false; error: string };

export const ok = (message?: string, data?: unknown): ActionResult => ({ ok: true, message, data });
export const fail = (error: string): ActionResult => ({ ok: false, error });

/** Turns Postgres / PostgREST errors into user-facing messages. */
export function dbError(error: { message?: string; code?: string } | null | undefined, fallback = "Something went wrong") {
  if (!error) return fallback;
  if (error.code === "42501" || /row-level security|permission denied|Not authorized/i.test(error.message ?? "")) {
    return "You do not have permission to do that.";
  }
  if (error.code === "23505") return "That already exists.";
  if (error.code === "23503") return "A related record is missing or still in use.";
  if (error.code === "23514") return "Some values are out of the allowed range.";
  return error.message || fallback;
}

/** Read a FormData field as a trimmed string ("" when absent). */
export function str(form: FormData, key: string) {
  const v = form.get(key);
  return typeof v === "string" ? v.trim() : "";
}

export function optStr(form: FormData, key: string) {
  const v = str(form, key);
  return v === "" ? null : v;
}

export function int(form: FormData, key: string, fallback = 0) {
  const v = str(form, key);
  if (v === "") return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? Math.trunc(n) : fallback;
}

export function bool(form: FormData, key: string) {
  const v = form.get(key);
  return v === "on" || v === "true" || v === "1";
}

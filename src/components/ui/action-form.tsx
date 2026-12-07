"use client";

import { useActionState, useEffect, useRef } from "react";
import { reloadWithFlash } from "@/lib/flash";
import { useFormStatus } from "react-dom";
import type { ActionResult } from "@/lib/actions";
import { buttonClass, type ButtonVariant } from "./button";
import { Spinner } from "./misc";
import { cn } from "./cn";

type Action = (prev: ActionResult | null, formData: FormData) => Promise<ActionResult>;

/**
 * Form bound to a server action returning ActionResult. Shows inline
 * success / error feedback and an optional confirmation prompt.
 */
export function ActionForm({
  action,
  children,
  className,
  confirm,
  resetOnSuccess,
  hideMessages,
  onSuccess,
}: {
  action: Action;
  children: React.ReactNode;
  className?: string;
  confirm?: string;
  resetOnSuccess?: boolean;
  hideMessages?: boolean;
  onSuccess?: (result: ActionResult) => void;
}) {
  const [state, formAction] = useActionState<ActionResult | null, FormData>(action, null);
  const ref = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state?.ok) {
      if (resetOnSuccess) ref.current?.reset();
      onSuccess?.(state);
      // Actions don't send a refreshed page back (see lib/revalidate.ts).
      // A quick reload shows fresh data; the message is shown as a toast.
      reloadWithFlash(state.message);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  return (
    <form
      ref={ref}
      action={formAction}
      className={className}
      onSubmit={(e) => {
        if (confirm && !window.confirm(confirm)) e.preventDefault();
      }}
    >
      {children}
      {!hideMessages && state && !state.ok && (
        <p role="alert" className="mt-2 text-sm text-red-600">
          {state.error}
        </p>
      )}
      {!hideMessages && state?.ok && state.message && (
        <p role="status" className="mt-2 text-sm text-emerald-700">
          {state.message}
        </p>
      )}
    </form>
  );
}

export function SubmitButton({
  children,
  variant = "primary",
  size = "md",
  className,
  pendingText,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: "sm" | "md" | "lg";
  pendingText?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending || props.disabled}
      className={cn(buttonClass(variant, size), className)}
      aria-busy={pending}
      {...props}
    >
      {pending && <Spinner />}
      {pending && pendingText ? pendingText : children}
    </button>
  );
}

import Link from "next/link";
import { PasswordInput } from "@/components/ui/password-input";
import type { Metadata } from "next";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { Field, Input } from "@/components/ui/form";
import { signUp } from "../actions";
import { getAuthProviders } from "@/lib/auth-providers";
import { GoogleSignInButton, OrDivider } from "@/components/google-sign-in";
import { AuthShell } from "../auth-shell";

export const metadata: Metadata = { title: "Create account" };

export default async function SignupPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next = "/passport/edit?new=1" } = await searchParams;
  const providers = await getAuthProviders();
  return (
    <AuthShell
      title="Create your account"
      subtitle="One account gives you a permanent Player Passport you can reuse in every tournament."
      footer={
        <>
          Already registered?{" "}
          <Link href={`/login?next=${encodeURIComponent(next)}`} className="font-semibold text-brand-700 hover:underline">
            Sign in
          </Link>
        </>
      }
    >
      {providers.google && (
        <>
          <GoogleSignInButton next={next} label="Sign up with Google" />
          <OrDivider />
        </>
      )}
      <ActionForm action={signUp} className="space-y-4">
        <input type="hidden" name="next" value={next} />
        <Field label="Full name" htmlFor="full_name">
          <Input id="full_name" name="full_name" autoComplete="name" required minLength={2} maxLength={80} />
        </Field>
        <Field label="Email" htmlFor="email">
          <Input id="email" name="email" type="email" autoComplete="email" inputMode="email" required placeholder="you@example.com" />
        </Field>
        <Field label="Phone (optional)" htmlFor="phone" hint="Only visible to you and platform admins.">
          <Input id="phone" name="phone" type="tel" autoComplete="tel" inputMode="tel" />
        </Field>
        <Field label="Password" htmlFor="password" hint="At least 8 characters.">
          <PasswordInput id="password" name="password" autoComplete="new-password" required minLength={8} />
        </Field>
        <SubmitButton className="w-full" size="lg" pendingText="Creating account…">
          Create account
        </SubmitButton>
      </ActionForm>
    </AuthShell>
  );
}

import Link from "next/link";
import { PasswordInput } from "@/components/ui/password-input";
import type { Metadata } from "next";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { Field, Input } from "@/components/ui/form";
import { Alert } from "@/components/ui/misc";
import { signIn } from "../actions";
import { getAuthProviders } from "@/lib/auth-providers";
import { GoogleSignInButton, OrDivider } from "@/components/google-sign-in";
import { AuthShell } from "../auth-shell";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const { next = "/dashboard", error } = await searchParams;
  const providers = await getAuthProviders();
  return (
    <AuthShell
      title="Welcome back"
      subtitle="Sign in to manage your passport, teams and tournaments."
      footer={
        <>
          New here?{" "}
          <Link href={`/signup?next=${encodeURIComponent(next)}`} className="font-semibold text-brand-700 hover:underline">
            Create an account
          </Link>
        </>
      }
    >
      {error && (
        <Alert tone="error" className="mb-5">
          {error}
        </Alert>
      )}
      {providers.google && (
        <>
          <GoogleSignInButton next={next} />
          <OrDivider />
        </>
      )}
      <ActionForm action={signIn} className="space-y-4">
        <input type="hidden" name="next" value={next} />
        <Field label="Email" htmlFor="email">
          <Input id="email" name="email" type="email" autoComplete="email" inputMode="email" required placeholder="you@example.com" />
        </Field>
        <Field label="Password" htmlFor="password">
          <PasswordInput id="password" name="password" autoComplete="current-password" required />
        </Field>
        <SubmitButton className="w-full" size="lg" pendingText="Signing in…">
          Sign in
        </SubmitButton>
      </ActionForm>
    </AuthShell>
  );
}

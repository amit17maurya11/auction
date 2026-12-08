import Link from "next/link";
import { PasswordInput } from "@/components/ui/password-input";
import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/form";
import { PageHeader } from "@/components/ui/misc";
import { Badge } from "@/components/ui/badge";
import { changePassword, updateAccount } from "./actions";
import { ArrowRight, Bell, KeyRound, UserRound } from "lucide-react";

export const metadata: Metadata = { title: "Account settings" };

export default async function SettingsPage() {
  const { profile, user } = await requireUser("/settings");
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Account settings" description="Your private account details. Your public cricket identity lives in your Player Passport." />
      <div className="space-y-6">
        <Card>
          <CardHeader icon={<UserRound />} title="Account" description="Private details — not shown on your passport." action={<Badge tone="brand" className="capitalize">{profile.role}</Badge>} />
          <CardBody>
            <ActionForm action={updateAccount} className="space-y-4">
              <Field label="Email">
                <Input value={user.email ?? ""} disabled readOnly />
              </Field>
              <Field label="Full name" htmlFor="full_name">
                <Input id="full_name" name="full_name" defaultValue={profile.full_name} required />
              </Field>
              <Field label="Phone" htmlFor="phone" hint="Private — never shown on your public profile.">
                <Input id="phone" name="phone" type="tel" defaultValue={profile.phone ?? ""} />
              </Field>
              <SubmitButton>Save</SubmitButton>
            </ActionForm>
          </CardBody>
        </Card>
        <Card>
          <CardHeader icon={<KeyRound />} title="Change password" />
          <CardBody>
            <ActionForm action={changePassword} className="space-y-4" resetOnSuccess>
              <Field label="New password" htmlFor="password">
                <PasswordInput id="password" name="password" minLength={8} required autoComplete="new-password" />
              </Field>
              <Field label="Confirm password" htmlFor="confirm">
                <PasswordInput id="confirm" name="confirm" minLength={8} required autoComplete="new-password" />
              </Field>
              <SubmitButton variant="secondary">Update password</SubmitButton>
            </ActionForm>
          </CardBody>
        </Card>
        <Card>
          <CardHeader icon={<Bell />} title="Notifications" description="Choose which in-app notifications you receive." />
          <CardBody>
            <Link href="/notifications/preferences" className="text-sm font-medium text-brand-700 hover:underline">
              Manage notification preferences <ArrowRight className="inline size-4" aria-hidden />
            </Link>
          </CardBody>
        </Card>
      </div>
    </div>
  );
}

import type { Metadata } from "next";
import { requireUser, getMyPlayer } from "@/lib/auth";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Checkbox, Field, Input, Options, Select, Textarea } from "@/components/ui/form";
import { Alert, PageHeader } from "@/components/ui/misc";
import { PassportNav } from "@/components/passport/passport-nav";
import { PhotoUpload } from "@/components/passport/photo-upload";
import { BATTING_STYLES, BOWLING_STYLES, PLAYING_ROLES } from "@/lib/format";
import { savePassport } from "./actions";
import { UserRound } from "lucide-react";

export const metadata: Metadata = { title: "Edit Player Passport" };

export default async function EditPassportPage() {
  const { profile, user } = await requireUser("/passport/edit");
  const player = await getMyPlayer();
  const isNew = !player;

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        eyebrow={isNew ? "Step 1 of 1" : player.player_code}
        title={isNew ? "Create your Player Passport" : "Edit Player Passport"}
        description={
          isNew
            ? "Your passport is your permanent cricket identity. Fill it once and reuse it for every tournament you join."
            : "Changes appear on your public profile immediately."
        }
      />
      {!isNew && <PassportNav />}
      {isNew && (
        <div className="mb-6">
          <Alert tone="info">
            You&apos;ll receive a permanent Player ID (like <span className="font-mono">SE-2026-00124</span>), a public profile
            page and a QR code you can share.
          </Alert>
        </div>
      )}
      {player?.is_verified && (
        <div className="mb-6">
          <Alert tone="warning">
            Your passport is <strong>verified</strong>. Changing your name or date of birth will require re-verification by a
            tournament organiser.
          </Alert>
        </div>
      )}
      <Card>
        <CardHeader icon={<UserRound />} title="Identity & playing profile" description="Shown on your public Player Passport." />
        <CardBody>
          <ActionForm action={savePassport} className="space-y-5">
            <PhotoUpload userId={user.id} name={player?.full_name ?? profile.full_name} initialUrl={player?.photo_url ?? null} />
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Full name" htmlFor="full_name" className="sm:col-span-2">
                <Input
                  id="full_name"
                  name="full_name"
                  required
                  minLength={2}
                  maxLength={80}
                  defaultValue={player?.full_name ?? profile.full_name}
                />
              </Field>
              <Field label="Date of birth" htmlFor="date_of_birth" hint="Private to you and organisers; used for verification.">
                <Input id="date_of_birth" name="date_of_birth" type="date" defaultValue={player?.date_of_birth ?? ""} />
              </Field>
              <Field label="City" htmlFor="city">
                <Input id="city" name="city" maxLength={60} defaultValue={player?.city ?? ""} />
              </Field>
              <Field label="Playing role" htmlFor="playing_role">
                <Select id="playing_role" name="playing_role" required defaultValue={player?.playing_role ?? ""}>
                  <Options map={PLAYING_ROLES} includeEmpty="Select role" />
                </Select>
              </Field>
              <Field label="Batting style" htmlFor="batting_style">
                <Select id="batting_style" name="batting_style" required defaultValue={player?.batting_style ?? "right_hand"}>
                  <Options map={BATTING_STYLES} />
                </Select>
              </Field>
              <Field label="Bowling style" htmlFor="bowling_style" className="sm:col-span-2">
                <Select id="bowling_style" name="bowling_style" required defaultValue={player?.bowling_style ?? "none"}>
                  <Options map={BOWLING_STYLES} />
                </Select>
              </Field>
              <Field label="About you (optional)" htmlFor="bio" className="sm:col-span-2" hint="Max 1000 characters.">
                <Textarea id="bio" name="bio" maxLength={1000} rows={4} defaultValue={player?.bio ?? ""} />
              </Field>
            </div>
            <Checkbox
              name="is_public"
              defaultChecked={player?.is_public ?? true}
              label="Show my passport in the public player directory and on my shareable profile link"
            />
            <p className="-mt-3 pl-7 text-xs leading-5 text-slate-500">
              Even when hidden, organisers and team owners of tournaments you register for can still view your passport.
            </p>
            <div className="flex justify-end border-t border-slate-100 pt-5">
              <SubmitButton size="lg" pendingText="Saving…" className="w-full sm:w-auto">
                {isNew ? "Create passport" : "Save changes"}
              </SubmitButton>
            </div>
          </ActionForm>
        </CardBody>
      </Card>
    </div>
  );
}

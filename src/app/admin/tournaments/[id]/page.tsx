import { CircleDot, Flag, Link2, Settings, Smartphone } from "lucide-react";
import { requireTournamentAdmin } from "@/lib/auth";
import { TOURNAMENT_STATUS } from "@/lib/format";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Options, Select } from "@/components/ui/form";
import { Alert } from "@/components/ui/misc";
import { TournamentFields } from "@/components/admin/tournament-fields";
import { ImageUpload } from "@/components/admin/image-upload";
import { PageIntro } from "@/components/admin/page-intro";
import { SetupChecklist } from "@/components/admin/setup-checklist";
import { StickySaveBar } from "@/components/admin/sticky-save-bar";
import { buildSetupSteps, loadSetupState } from "@/components/admin/setup-state";
import { CopyLink } from "@/components/admin/copy-link";
import { setTournamentStatus, toggleRegistration, updateTournament } from "./actions";
import { env } from "@/lib/env";
import { qrSvg } from "@/lib/passport/qr";

export default async function TournamentSettings({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { tournament: t } = await requireTournamentAdmin(id);
  const registerUrl = `${env.siteUrl}/register/${t.slug}`;
  const [registerQr, state] = await Promise.all([qrSvg(registerUrl), loadSetupState(t.id)]);
  const steps = buildSetupSteps(t, state);
  const canToggle = t.status === "draft" || t.status === "registration";

  const registrationStep = (
    <div className="grid gap-4 rounded-xl border border-slate-200 bg-white p-4 md:grid-cols-[auto_1fr]">
      <div className="mx-auto w-36 shrink-0 rounded-xl border border-slate-200 bg-white p-2 md:mx-0" aria-label="QR code of the registration link" role="img">
        <div dangerouslySetInnerHTML={{ __html: registerQr }} />
      </div>
      <div className="min-w-0 space-y-3">
        <div>
          <p className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
            <Link2 className="size-4 text-brand-700" aria-hidden /> Registration link
          </p>
          <p className="text-sm text-slate-500">Players open this link on their phone, pay, upload the screenshot and fill in their details.</p>
        </div>
        <CopyLink url={registerUrl} shareText={`Register for ${t.name} here:`} />
        {canToggle ? (
          <ActionForm action={toggleRegistration}>
            <input type="hidden" name="tournament_id" value={t.id} />
            <input type="hidden" name="open" value={t.registration_open ? "0" : "1"} />
            <SubmitButton variant={t.registration_open ? "outline" : "primary"} className="w-full sm:w-auto">
              {t.registration_open ? "Close registration" : "Open registration"}
            </SubmitButton>
            <p className="mt-1.5 text-xs text-slate-500">
              {t.registration_open ? "Players can register now. Close it when you have enough players." : "The link only works after you open registration."}
            </p>
          </ActionForm>
        ) : (
          <Alert tone="info">Registration has closed because the auction stage has started.</Alert>
        )}
        {t.registration_fee > 0 && !t.payment_qr_url && <Alert tone="warning">Upload your UPI QR code in the Payment section below so players can pay.</Alert>}
      </div>
    </div>
  );

  return (
    <div className="space-y-8">
      <PageIntro icon={<Flag />}>
        This is your tournament&apos;s control centre. Work through the checklist from top to bottom — the green button always shows what to do next.
      </PageIntro>

      <SetupChecklist steps={steps} extra={{ registration: registrationStep }} />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader icon={<Settings />} title="Tournament settings" description="Change details any time. Players see updates straight away." />
          <CardBody>
            <ActionForm action={updateTournament}>
              <input type="hidden" name="tournament_id" value={t.id} />
              <TournamentFields
                t={t}
                bannerSlot={<ImageUpload bucket="tournament-assets" pathPrefix={t.id} name="banner_url" defaultUrl={t.banner_url} label="Banner image (optional)" />}
                paymentSlot={
                  <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
                    <ImageUpload
                      bucket="tournament-assets"
                      pathPrefix={t.id}
                      name="payment_qr_url"
                      defaultUrl={t.payment_qr_url}
                      label="Payment QR code (UPI)"
                      aspect="aspect-square max-w-56 bg-white"
                    />
                    <p className="mt-2 flex items-start gap-1.5 text-xs leading-5 text-slate-500">
                      <Smartphone className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                      Open GPay / PhonePe / Paytm → &quot;Receive money&quot; / &quot;My QR&quot;, take a screenshot and upload it here. Players scan it to pay.
                    </p>
                  </div>
                }
              />
              <StickySaveBar note="Remember to save after changing anything above.">
                <SubmitButton pendingText="Saving…">Save changes</SubmitButton>
              </StickySaveBar>
            </ActionForm>
          </CardBody>
        </Card>
        <div className="space-y-6">
          <Card>
            <CardHeader icon={<CircleDot />} title="Tournament stage" description="Draft → Registration → Auction → Ongoing → Completed" />
            <CardBody>
              <ActionForm action={setTournamentStatus} className="space-y-3" confirm="Change the tournament stage?">
                <input type="hidden" name="tournament_id" value={t.id} />
                <Select name="status" defaultValue={t.status} aria-label="Stage">
                  <Options map={TOURNAMENT_STATUS} />
                </Select>
                <SubmitButton variant="secondary" className="w-full">
                  Update stage
                </SubmitButton>
              </ActionForm>
              <p className="mt-3 text-xs leading-5 text-slate-500">
                You rarely need this: opening registration, starting and completing the auction move the stage automatically. Draft tournaments are hidden from the public.
              </p>
            </CardBody>
          </Card>
        </div>
      </div>
    </div>
  );
}

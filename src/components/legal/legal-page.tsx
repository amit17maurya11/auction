import { PageHeader } from "@/components/ui/misc";
import { Card, CardBody } from "@/components/ui/card";

/** Simple readable layout for policy pages. */
export function LegalPage({ title, updated, children }: { title: string; updated: string; children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader eyebrow="Legal" title={title} description={`Last updated ${updated}`} />
      <Card>
        <CardBody className="space-y-6 text-[15px] leading-relaxed text-slate-700 [&_h2]:font-display [&_h2]:text-xl [&_h2]:font-bold [&_h2]:text-slate-900 [&_li]:ml-5 [&_li]:list-disc [&_ul]:space-y-1.5">
          {children}
        </CardBody>
      </Card>
    </div>
  );
}

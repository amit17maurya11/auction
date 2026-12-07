import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { createClient } from "@/lib/supabase/server";
import type { Certificate } from "@/lib/types";
import { CERTIFICATE_NO_RE, qrPng, verifyUrl } from "@/lib/passport/qr";
import { pdfSafe } from "@/lib/passport/pdf-text";
import { formatDate } from "@/lib/format";

export const runtime = "nodejs";

const SUBTITLE: Record<Certificate["certificate_type"], string> = {
  participation: "Certificate of Participation",
  winner: "Certificate of Achievement",
  runner_up: "Certificate of Achievement",
  player_of_match: "Certificate of Excellence",
  best_batsman: "Certificate of Excellence",
  best_bowler: "Certificate of Excellence",
  best_fielder: "Certificate of Excellence",
  mvp: "Certificate of Excellence",
};

export async function GET(_req: Request, { params }: { params: Promise<{ certificateNo: string }> }) {
  const certificateNo = decodeURIComponent((await params).certificateNo).toUpperCase();
  if (!CERTIFICATE_NO_RE.test(certificateNo)) return new Response("Invalid certificate number", { status: 400 });

  const supabase = await createClient();
  const { data: cert } = await supabase
    .from("certificates")
    .select("*")
    .eq("certificate_no", certificateNo)
    .maybeSingle<Certificate>();
  if (!cert) return new Response("Certificate not found", { status: 404 });
  if (cert.revoked) {
    return new Response(`Certificate ${certificateNo} has been revoked${cert.revoked_reason ? `: ${cert.revoked_reason}` : ""}.`, {
      status: 410,
    });
  }

  const pdf = await PDFDocument.create();
  pdf.setTitle(`${cert.award_title} — ${cert.player_name}`);
  pdf.setSubject(cert.tournament_name);
  pdf.setProducer("CricAuction");
  const page = pdf.addPage([842, 595]); // A4 landscape
  const { width, height } = page.getSize();
  const serif = await pdf.embedFont(StandardFonts.TimesRomanBold);
  const serifItalic = await pdf.embedFont(StandardFonts.TimesRomanItalic);
  const sans = await pdf.embedFont(StandardFonts.Helvetica);
  const sansBold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const green = rgb(0.016, 0.47, 0.34);
  const dark = rgb(0.06, 0.09, 0.16);
  const muted = rgb(0.39, 0.45, 0.55);

  page.drawRectangle({ x: 0, y: 0, width, height, color: rgb(1, 1, 1) });
  page.drawRectangle({ x: 18, y: 18, width: width - 36, height: height - 36, borderColor: green, borderWidth: 4 });
  page.drawRectangle({ x: 28, y: 28, width: width - 56, height: height - 56, borderColor: rgb(0.8, 0.68, 0.3), borderWidth: 1 });
  page.drawRectangle({ x: 28, y: height - 92, width: width - 56, height: 64, color: green });

  const center = (text: string, y: number, size: number, font = sans, color = dark) => {
    const t = pdfSafe(text);
    let s = size;
    while (font.widthOfTextAtSize(t, s) > width - 140 && s > 10) s -= 1;
    page.drawText(t, { x: (width - font.widthOfTextAtSize(t, s)) / 2, y, size: s, font, color });
  };

  center("CRICAUCTION", height - 58, 14, sansBold, rgb(1, 1, 1));
  center("Verified Cricket Records", height - 76, 9, sans, rgb(0.85, 0.97, 0.92));
  center(SUBTITLE[cert.certificate_type].toUpperCase(), height - 145, 26, serif, green);
  center("This is proudly presented to", height - 190, 13, serifItalic, muted);
  center(cert.player_name, height - 240, 38, serif, dark);
  page.drawLine({ start: { x: 220, y: height - 252 }, end: { x: width - 220, y: height - 252 }, thickness: 1, color: rgb(0.8, 0.68, 0.3) });
  center(cert.certificate_type === "participation" ? "for participating in" : `for being awarded`, height - 285, 13, serifItalic, muted);
  if (cert.certificate_type !== "participation") {
    center(cert.award_title, height - 318, 24, sansBold, green);
    center(`in ${cert.tournament_name}`, height - 348, 16, sans, dark);
  } else {
    center(cert.tournament_name, height - 320, 24, sansBold, green);
  }

  // footer: date, number, QR
  const url = verifyUrl(cert.certificate_no);
  const qr = await pdf.embedPng(await qrPng(url, 300));
  const qrSize = 96;
  page.drawImage(qr, { x: width - 60 - qrSize, y: 52, width: qrSize, height: qrSize });
  page.drawText("Scan to verify", { x: width - 60 - qrSize + 14, y: 40, size: 8, font: sans, color: muted });

  page.drawText("DATE OF ISSUE", { x: 70, y: 110, size: 8, font: sansBold, color: muted });
  page.drawText(pdfSafe(formatDate(cert.issued_on)), { x: 70, y: 94, size: 13, font: sans, color: dark });
  page.drawText("CERTIFICATE NO.", { x: 70, y: 70, size: 8, font: sansBold, color: muted });
  page.drawText(cert.certificate_no, { x: 70, y: 54, size: 13, font: sans, color: dark });
  page.drawText(pdfSafe(`Verify online: ${url}`), { x: 70, y: 36, size: 7, font: sans, color: muted });

  const bytes = await pdf.save();
  const fileName = `${cert.certificate_no}.pdf`;
  return new Response(Buffer.from(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${fileName}"`,
      "Cache-Control": "private, no-store",
    },
  });
}

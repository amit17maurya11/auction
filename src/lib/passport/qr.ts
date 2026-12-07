import "server-only";
import QRCode from "qrcode";
import { env } from "@/lib/env";

export const profileUrl = (playerCode: string) => `${env.siteUrl}/players/${encodeURIComponent(playerCode)}`;
export const verifyUrl = (certificateNo: string) => `${env.siteUrl}/verify/${encodeURIComponent(certificateNo)}`;

/** Inline SVG QR code (trusted output from the qrcode library). */
export function qrSvg(text: string) {
  return QRCode.toString(text, {
    type: "svg",
    margin: 1,
    errorCorrectionLevel: "M",
    color: { dark: "#0f172a", light: "#ffffff" },
  });
}

export function qrPng(text: string, width = 600) {
  return QRCode.toBuffer(text, { type: "png", width, margin: 2, errorCorrectionLevel: "M" });
}

/** Player codes look like SE-2026-00124. */
export const PLAYER_CODE_RE = /^[A-Z]{1,8}-\d{4}-\d{5,}$/;
export const CERTIFICATE_NO_RE = /^CERT-\d{4}-[A-F0-9]{10}$/;

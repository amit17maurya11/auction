/**
 * pdf-lib's standard fonts only support WinAnsi. Strip accents and replace
 * anything else so certificate generation never throws on exotic names.
 */
export function pdfSafe(text: string) {
  return text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[–—]/g, "-")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, "?");
}

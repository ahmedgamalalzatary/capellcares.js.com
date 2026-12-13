import { getDict, type Language } from "@capella/shared";
import { FALLBACK_SITE_URL } from "@/shared/constants/brand";

export type ReplyPart =
  | { type: "text"; text: string }
  | { type: "link"; href: string; label: string; external: boolean };

/** Right-to-left when the text has at least as many Arabic letters as Latin ones; undefined (the page decides) when it has neither. */
export function replyDirection(text: string): "rtl" | "ltr" | undefined {
  const arabic = text.match(/[؀-ۿ]/g)?.length ?? 0;
  const latin = text.match(/[A-Za-z]/g)?.length ?? 0;
  if (arabic === 0 && latin === 0) return undefined;
  return arabic >= latin ? "rtl" : "ltr";
}

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const siteOrigin = escapeRegExp(new URL(FALLBACK_SITE_URL).host.replace(/^www\./, ""));

/**
 * Only the footer's two customer service links are ever made clickable: its WhatsApp chat, and the help center page as /ar/... or /en/... (with or without the shop's address).
 * Anything else the model writes, a wrong path or another number included, stays plain text. A trailing full stop or comma is not part of the link.
 */
function linkPattern(lang: Language) {
  const footer = getDict(lang).footer;
  const helpCenter = String.raw`(\/(?:ar|en)${escapeRegExp(footer.helpcenterHref)})\/?(?![\w-])`;
  return new RegExp(
    String.raw`(${escapeRegExp(footer.connectWhatsappHref)})(?!\d)|https?:\/\/(?:www\.)?${siteOrigin}${helpCenter}|(?<![\w./:])${helpCenter}`,
    "g"
  );
}

/** The assistant's reply split into text and links, with the footer's names for the customer service links (WhatsApp and the help center). */
export function replyParts(text: string, lang: Language): ReplyPart[] {
  const footer = getDict(lang).footer;
  const parts: ReplyPart[] = [];
  let last = 0;
  for (const match of text.matchAll(linkPattern(lang))) {
    const [whole, whatsapp, fullAddressPath, barePath] = match;
    const path = fullAddressPath ?? barePath;
    const start = match.index ?? 0;
    if (start > last) parts.push({ type: "text", text: text.slice(last, start) });
    if (whatsapp) {
      parts.push({ type: "link", href: whatsapp, label: footer.connectWhatsapp, external: true });
    } else if (path) {
      parts.push({ type: "link", href: path, label: footer.helpcenter, external: false });
    }
    last = start + whole.length;
  }
  if (last < text.length) parts.push({ type: "text", text: text.slice(last) });
  return parts.length > 0 ? parts : [{ type: "text", text }];
}

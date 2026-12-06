import { getDict, type Language } from "@capella/shared";
import { FALLBACK_SITE_URL } from "@/constants/brand";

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
 * Only links into the shop are ever made clickable: a WhatsApp chat (wa.me), and the shop's own pages written as /ar/... or /en/... (with or without the shop's address).
 * Anything else the model writes stays plain text. A trailing full stop or comma is not part of the link.
 */
const SHOP_PATH = String.raw`(\/(?:ar|en)(?:\/[\w-]+)*\/?)(?![\w-])`;
const LINK_PATTERN = new RegExp(
  String.raw`(https?:\/\/wa\.me\/\d+)|https?:\/\/(?:www\.)?${siteOrigin}${SHOP_PATH}|(?<![\w./:])${SHOP_PATH}`,
  "g"
);

/** The assistant's reply split into text and links, with the footer's names for the customer service links (WhatsApp and the help center). */
export function replyParts(text: string, lang: Language): ReplyPart[] {
  const footer = getDict(lang).footer;
  const parts: ReplyPart[] = [];
  let last = 0;
  for (const match of text.matchAll(LINK_PATTERN)) {
    const [whole, whatsapp, fullAddressPath, barePath] = match;
    const path = fullAddressPath ?? barePath;
    const start = match.index ?? 0;
    if (start > last) parts.push({ type: "text", text: text.slice(last, start) });
    if (whatsapp) {
      parts.push({ type: "link", href: whatsapp, label: footer.connectWhatsapp, external: true });
    } else if (path) {
      const href = path.length > 1 && path.endsWith("/") ? path.slice(0, -1) : path;
      const isHelpCenter = href.replace(/^\/(ar|en)/, "") === footer.helpcenterHref;
      parts.push({ type: "link", href, label: isHelpCenter ? footer.helpcenter : href, external: false });
    }
    last = start + whole.length;
  }
  if (last < text.length) parts.push({ type: "text", text: text.slice(last) });
  return parts.length > 0 ? parts : [{ type: "text", text }];
}

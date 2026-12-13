import { describe, expect, it } from "vitest";
import { getDict } from "@capella/shared";

import { replyDirection, replyParts } from "@/features/ask-capella/lib/ask-capella-reply";

const footer = { ar: getDict("ar").footer, en: getDict("en").footer };

describe("replyDirection", () => {
  it("is right-to-left for Arabic text and left-to-right for English, whatever the page language", () => {
    expect(replyDirection("جربي شامبو ضد القشرة")).toBe("rtl");
    expect(replyDirection("Try the anti-dandruff shampoo")).toBe("ltr");
    // Mostly Arabic with a product name in English is still Arabic.
    expect(replyDirection("جربي Rosemary oil مرتين في الأسبوع")).toBe("rtl");
  });

  it("leaves text with no letters (numbers, emoji) to the page", () => {
    expect(replyDirection("400 👍")).toBeUndefined();
  });
});

describe("replyParts", () => {
  it("turns the footer's WhatsApp link and help center page into named links, the rest stays text", () => {
    const text = `Talk to us on ${footer.en.connectWhatsappHref} or visit /en${footer.en.helpcenterHref}.`;

    expect(replyParts(text, "en")).toEqual([
      { type: "text", text: "Talk to us on " },
      { type: "link", href: footer.en.connectWhatsappHref, label: footer.en.connectWhatsapp, external: true },
      { type: "text", text: " or visit " },
      { type: "link", href: `/en${footer.en.helpcenterHref}`, label: footer.en.helpcenter, external: false },
      { type: "text", text: "." }
    ]);
  });

  it("names the links in the page's language, and reads the shop's own full address as a page link", () => {
    const parts = replyParts(`كلمينا هنا https://capellacares.com/ar${footer.ar.helpcenterHref}، أو ${footer.ar.connectWhatsappHref}`, "ar");

    expect(parts.filter((part) => part.type === "link")).toEqual([
      { type: "link", href: `/ar${footer.ar.helpcenterHref}`, label: footer.ar.helpcenter, external: false },
      { type: "link", href: footer.ar.connectWhatsappHref, label: footer.ar.connectWhatsapp, external: true }
    ]);
  });

  it("never links an address outside the shop", () => {
    expect(replyParts("See https://evil.example/login now", "en")).toEqual([{ type: "text", text: "See https://evil.example/login now" }]);
  });

  it("links only the two support links: a wrong path or another WhatsApp number stays plain text", () => {
    // A small model wrote /ar/chat for the help center once; it must never become a link to a missing page.
    expect(replyParts("visit /en/chat or https://wa.me/200000000000", "en")).toEqual([
      { type: "text", text: "visit /en/chat or https://wa.me/200000000000" }
    ]);
  });

  it("a reply with no links is one text part", () => {
    expect(replyParts("Try the shampoo.", "en")).toEqual([{ type: "text", text: "Try the shampoo." }]);
  });
});

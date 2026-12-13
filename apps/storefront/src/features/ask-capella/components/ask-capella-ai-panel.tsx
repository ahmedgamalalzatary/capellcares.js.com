"use client";

import Link from "next/link";
import type { Language } from "@capella/shared";
import type { useCapellaAi } from "@/features/ask-capella/hooks/use-capella-ai";
import { replyDirection, replyParts } from "@/features/ask-capella/lib/ask-capella-reply";
import { AskCapellaResultSections, hasAskCapellaResults } from "@/features/ask-capella/components/ask-capella-results";
import { CapellaBubble, ChatInput, TypingBubble, UserBubble } from "@/features/ask-capella/components/ask-capella-chat-parts";
import { RevealText } from "@/features/ask-capella/components/ask-capella-reveal";

/** The AI chat endpoint refuses a question longer than this. */
const MAX_QUESTION_LENGTH = 1000;

const LINK_CLASS = "font-bold text-accent underline underline-offset-2";

/** A reply with its customer service links made clickable: WhatsApp opens in a new tab, a shop page opens here (and closes the panel, as the cards do). */
function ReplyWithLinks({ text, lang, onClose }: { text: string; lang: Language; onClose: () => void }) {
  return (
    <>
      {replyParts(text, lang).map((part, i) => {
        if (part.type === "text") return part.text;
        return part.external ? (
          <a key={i} href={part.href} target="_blank" rel="noopener noreferrer" className={LINK_CLASS}>{part.label}</a>
        ) : (
          <Link key={i} href={part.href} onClick={onClose} className={LINK_CLASS}>{part.label}</Link>
        );
      })}
    </>
  );
}

const SUPPORT_BUTTON_CLASS = "rounded-(--radius-pill) border border-accent px-3 py-1.5 text-xs font-semibold text-accent transition-colors hover:bg-accent hover:text-white";

/** Under a reply that points to customer service: the footer's own two links, WhatsApp (new tab) and the help center page. */
function SupportLinks({ lang, dict, onClose }: { lang: Language; dict: ReturnType<typeof useCapellaAi>["dict"]; onClose: () => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      <a href={dict.footer.connectWhatsappHref} target="_blank" rel="noopener noreferrer" className={SUPPORT_BUTTON_CLASS}>{dict.footer.connectWhatsapp}</a>
      <Link href={`/${lang}${dict.footer.helpcenterHref}`} onClick={onClose} className={SUPPORT_BUTTON_CLASS}>{dict.footer.helpcenter}</Link>
    </div>
  );
}

/** The Ask AI tab: the shop's AI assistant replies in words, with cards for what it recommends. The chat state lives in the overlay, whose header holds New chat. */
export function AskCapellaAiPanel({ lang, chat, onClose }: { lang: Language; chat: ReturnType<typeof useCapellaAi>; onClose: () => void }) {
  const { ask, bottomRef, dict, freshIndex, input, inputRef, isAr, messages, pending, progress, send, setInput } = chat;

  // Only the latest reply offers follow-ups; once the customer moves on, older suggestions would be out of date.
  const last = messages[messages.length - 1];
  const followUps = !pending && last?.role === "capella" && !last.error ? last.followUps ?? [] : [];

  return (
    <>
      <div className="flex flex-1 flex-col gap-4 overflow-y-auto overscroll-contain p-4">
        <CapellaBubble>
          <p className="text-sm leading-[1.65] text-(--ink-2)">{dict.ask.ai.welcome}</p>
          <p className="mt-1.5 text-xs text-(--ink-3)">{dict.ask.ai.note}</p>
        </CapellaBubble>

        {messages.map((msg, i) =>
          msg.role === "user" ? (
            <UserBubble key={i} text={msg.text} />
          ) : (
            <CapellaBubble key={i}>
              <div className="flex flex-col gap-3 text-sm">
                <RevealText text={msg.text} animate={i === freshIndex && !msg.error} dir={replyDirection(msg.text)} className="whitespace-pre-line leading-[1.6] text-(--ink-2)">
                  {msg.error ? undefined : <ReplyWithLinks text={msg.text} lang={lang} onClose={onClose} />}
                </RevealText>
                {!msg.error && msg.customerService && <SupportLinks lang={lang} dict={dict} onClose={onClose} />}
                {!msg.error && hasAskCapellaResults(msg.results) && (
                  <AskCapellaResultSections results={msg.results} lang={lang} dict={dict} onClose={onClose} withAddToCart />
                )}
              </div>
            </CapellaBubble>
          )
        )}

        {followUps.length > 0 && (
          <div role="group" aria-label={dict.ask.ai.suggestions} className="ms-9 flex flex-wrap gap-2 animate-[ask-bubble-in_180ms_ease_both]">
            {followUps.map((question) => (
              <button
                key={question}
                type="button"
                dir={replyDirection(question)}
                onClick={() => ask(question)}
                className="rounded-(--radius-pill) border border-(--hairline) bg-white px-3 py-1.5 text-start text-xs leading-normal text-accent transition-colors hover:border-accent"
              >
                {question}
              </button>
            ))}
          </div>
        )}

        {pending && <TypingBubble label={progress} />}
        <div ref={bottomRef} />
      </div>

      <ChatInput inputRef={inputRef} value={input} onChange={setInput} onSend={send} placeholder={dict.ask.ai.typeMessage} pending={pending} isAr={isAr} maxLength={MAX_QUESTION_LENGTH} />
    </>
  );
}

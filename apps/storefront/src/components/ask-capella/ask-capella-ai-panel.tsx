"use client";

import type { Language } from "@capella/shared";
import { useCapellaAi } from "../../hooks/use-capella-ai";
import { AskCapellaResultSections, hasAskCapellaResults } from "./ask-capella-results";
import { CapellaBubble, ChatInput, TypingBubble, UserBubble } from "./ask-capella-chat-parts";

/** The Ask AI tab: the shop's AI assistant replies in words, with cards for what it recommends. */
export function AskCapellaAiPanel({ lang, active, onClose }: { lang: Language; active: boolean; onClose: () => void }) {
  const { ask, bottomRef, dict, input, inputRef, isAr, messages, newChat, pending, send, setInput } = useCapellaAi({ lang, active });

  // Only the latest reply offers follow-ups; once the customer moves on, older suggestions would be out of date.
  const last = messages[messages.length - 1];
  const followUps = !pending && last?.role === "capella" && !last.error ? last.followUps ?? [] : [];

  return (
    <>
      <div className="flex flex-1 flex-col gap-4 overflow-y-auto p-4">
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
                <p className="whitespace-pre-line leading-[1.6] text-(--ink-2)">{msg.text}</p>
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
                onClick={() => ask(question)}
                className="rounded-(--radius-pill) border border-(--hairline) bg-white px-3 py-1.5 text-start text-xs leading-normal text-accent transition-colors hover:border-accent"
              >
                {question}
              </button>
            ))}
          </div>
        )}

        {pending && <TypingBubble />}
        <div ref={bottomRef} />
      </div>

      {messages.length > 0 && !pending && (
        <div className="flex shrink-0 justify-end bg-canvas px-4 pt-2">
          <button
            type="button"
            onClick={newChat}
            className="flex items-center gap-1 text-xs text-(--ink-3) transition-colors hover:text-accent"
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true">
              <path d="M12 5v14M5 12h14" />
            </svg>
            {dict.ask.ai.newChat}
          </button>
        </div>
      )}

      <ChatInput inputRef={inputRef} value={input} onChange={setInput} onSend={send} placeholder={dict.ask.ai.typeMessage} pending={pending} isAr={isAr} />
    </>
  );
}

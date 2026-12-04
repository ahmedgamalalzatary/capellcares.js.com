"use client";

import type { Language } from "@capella/shared";
import { useCapellaAi } from "../../hooks/use-capella-ai";
import { AskCapellaResultSections, hasAskCapellaResults } from "./ask-capella-results";
import { CapellaBubble, ChatInput, TypingBubble, UserBubble } from "./ask-capella-chat-parts";

/** The Ask AI tab: the shop's AI assistant replies in words, with cards for what it recommends. */
export function AskCapellaAiPanel({ lang, active, onClose }: { lang: Language; active: boolean; onClose: () => void }) {
  const { bottomRef, dict, input, inputRef, isAr, messages, pending, send, setInput } = useCapellaAi({ lang, active });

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
                  <AskCapellaResultSections results={msg.results} lang={lang} dict={dict} onClose={onClose} />
                )}
              </div>
            </CapellaBubble>
          )
        )}

        {pending && <TypingBubble />}
        <div ref={bottomRef} />
      </div>

      <ChatInput inputRef={inputRef} value={input} onChange={setInput} onSend={send} placeholder={dict.ask.ai.typeMessage} pending={pending} isAr={isAr} />
    </>
  );
}

"use client";

import type { Language } from "@capella/shared";
import { useAskCapella } from "@/features/ask-capella/hooks/use-ask-capella";
import { AskCapellaReplyContent } from "@/features/ask-capella/components/ask-capella-results";
import { CapellaBubble, ChatInput, TypingBubble, UserBubble } from "@/features/ask-capella/components/ask-capella-chat-parts";

/** The Search tab: a catalog keyword search shown as a chat. */
export function AskCapellaSearchPanel({ lang, active, onClose }: { lang: Language; active: boolean; onClose: () => void }) {
  const { bottomRef, dict, input, inputRef, isAr, messages, pending, send, setInput } = useAskCapella({ lang, active });

  return (
    <>
      <div className="flex flex-1 flex-col gap-4 overflow-y-auto p-4">
        <CapellaBubble>
          <p className="text-sm leading-[1.65] text-(--ink-2)">{dict.ask.welcome}</p>
        </CapellaBubble>

        {messages.map((msg, i) =>
          msg.role === "user" ? (
            <UserBubble key={i} text={msg.text} />
          ) : (
            <CapellaBubble key={i}>
              <AskCapellaReplyContent results={msg.results} query={msg.query} lang={lang} dict={dict} error={msg.error} errorMessage={msg.errorMessage} onClose={onClose} />
            </CapellaBubble>
          )
        )}

        {pending && <TypingBubble />}
        <div ref={bottomRef} />
      </div>

      <ChatInput inputRef={inputRef} value={input} onChange={setInput} onSend={send} placeholder={dict.ask.typeMessage} pending={pending} isAr={isAr} />
    </>
  );
}

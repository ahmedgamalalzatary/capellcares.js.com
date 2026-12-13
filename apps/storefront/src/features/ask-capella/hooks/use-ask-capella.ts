"use client";

import { useRef, useState, useTransition } from "react";
import { getDict, type Language } from "@capella/shared";
import {
  EMPTY_STOREFRONT_SEARCH_RESULTS,
  searchStorefront
} from "@/features/search/lib/storefront-search";
import type { AskCapellaMessage, AskCapellaResults } from "@/features/ask-capella/types/ask-capella.types";
import { useChatInputFocus, useStoredConversation } from "@/features/ask-capella/hooks/use-chat-transcript";

const CONVERSATION_KEY = "capella:ask:v1";
const MAX_STORED_MESSAGES = 20;

/** The Search tab: each message is a catalog search. */
export function useAskCapella({ lang, active = true }: { lang: Language; active?: boolean }) {
  const dict = getDict(lang);
  const isAr = lang === "ar";
  const [messages, setMessages] = useStoredConversation<AskCapellaMessage>(CONVERSATION_KEY, MAX_STORED_MESSAGES);
  const [input, setInput] = useState("");
  const [requestPending, setRequestPending] = useState(false);
  const [transitionPending, startTransition] = useTransition();
  const requestInFlight = useRef(false);
  const pending = requestPending || transitionPending;
  const inputRef = useRef<HTMLInputElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  useChatInputFocus({
    active,
    inputRef,
    bottomRef,
    messages,
    pending,
    lastIsAnswer: messages[messages.length - 1]?.role === "capella"
  });

  function send() {
    const query = input.trim();
    if (!query || requestInFlight.current) {
      return;
    }

    requestInFlight.current = true;
    setRequestPending(true);
    setInput("");
    setMessages((previous) => [...previous, { role: "user", text: query }]);

    void (async () => {
      try {
        const results = await searchStorefront(query, lang);

        startTransition(() => {
          setMessages((previous) => [...previous, { role: "capella", results, query }]);
        });
      } catch {
        const results: AskCapellaResults = EMPTY_STOREFRONT_SEARCH_RESULTS;
        startTransition(() => {
          setMessages((previous) => [...previous, {
            role: "capella",
            results,
            query,
            error: true,
            errorMessage: isAr ? "حدث خطأ مؤقت. حاولي مرة أخرى." : "Temporary error. Please try again."
          }]);
        });
      } finally {
        requestInFlight.current = false;
        setRequestPending(false);
      }
    })();
  }

  return {
    bottomRef,
    dict,
    input,
    inputRef,
    isAr,
    messages,
    pending,
    send,
    setInput
  };
}

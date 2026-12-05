"use client";

import { useRef, useState, useTransition } from "react";
import { getDict, type Language } from "@capella/shared";
import { AskCapellaAiError, askCapellaAi, type AskCapellaAiTurn } from "@/lib/api/ask-capella-ai";
import { EMPTY_STOREFRONT_SEARCH_RESULTS } from "@/lib/storefront-search";
import type { AskCapellaAiMessage } from "../types/ask-capella.types";
import { useChatInputFocus, useStoredConversation } from "./use-chat-transcript";

const CONVERSATION_KEY = "capella:ask-ai:v1";
const MAX_STORED_MESSAGES = 20;
/** The API accepts up to 20 turns (and uses the last 10). */
const MAX_TURNS_SENT = 20;

function errorText(error: unknown, dict: ReturnType<typeof getDict>) {
  if (error instanceof AskCapellaAiError && error.status === 503) return dict.ask.ai.unavailable;
  if (error instanceof AskCapellaAiError && error.status === 429) return dict.ask.ai.busy;
  return dict.ask.ai.failed;
}

/** The Ask AI tab: the conversation goes to the shop's AI assistant, which replies with text and cards. */
export function useCapellaAi({ lang, active }: { lang: Language; active: boolean }) {
  const dict = getDict(lang);
  const isAr = lang === "ar";
  const [messages, setMessages] = useStoredConversation<AskCapellaAiMessage>(CONVERSATION_KEY, MAX_STORED_MESSAGES);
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
    ask(input);
  }

  /** Sends a question: the typed one, or a suggested follow-up the customer tapped. */
  function ask(question: string) {
    const text = question.trim();
    if (!text || requestInFlight.current) {
      return;
    }

    // Failed answers stay on screen but are not part of what the assistant is told.
    const earlier = messages.flatMap((message): AskCapellaAiTurn[] => {
      if (message.role === "user") return [{ role: "user", text: message.text }];
      return message.error ? [] : [{ role: "assistant", text: message.text }];
    });
    const history: AskCapellaAiTurn[] = [...earlier, { role: "user" as const, text }].slice(-MAX_TURNS_SENT);

    requestInFlight.current = true;
    setRequestPending(true);
    setInput("");
    setMessages((previous) => [...previous, { role: "user", text }]);

    void (async () => {
      try {
        const answer = await askCapellaAi(history, lang);
        startTransition(() => {
          setMessages((previous) => [...previous, {
            role: "capella",
            text: answer.reply,
            results: { products: answer.products, categories: [], offers: answer.offers, collections: answer.collections },
            followUps: answer.followUps
          }]);
        });
      } catch (error) {
        startTransition(() => {
          setMessages((previous) => [...previous, {
            role: "capella",
            text: errorText(error, dict),
            results: EMPTY_STOREFRONT_SEARCH_RESULTS,
            error: true
          }]);
        });
      } finally {
        requestInFlight.current = false;
        setRequestPending(false);
      }
    })();
  }

  /** Starts over: the thread is cleared on screen and in storage, so the next question is sent on its own. */
  function newChat() {
    if (requestInFlight.current) return;
    setMessages([]);
    setInput("");
    inputRef.current?.focus();
  }

  return {
    ask,
    bottomRef,
    dict,
    input,
    inputRef,
    isAr,
    messages,
    newChat,
    pending,
    send,
    setInput
  };
}

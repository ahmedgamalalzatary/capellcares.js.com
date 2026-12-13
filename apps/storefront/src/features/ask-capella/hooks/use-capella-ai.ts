"use client";

import { useRef, useState, useTransition } from "react";
import { getDict, type Language } from "@capella/shared";
import { useAuth } from "@/features/auth/state/auth-provider";
import { AskCapellaAiError, askCapellaAi, type AskCapellaAiProgress, type AskCapellaAiTurn } from "@/features/ask-capella/api/ask-capella-ai";
import { EMPTY_STOREFRONT_SEARCH_RESULTS } from "@/features/search/lib/storefront-search";
import type { AskCapellaAiMessage } from "@/features/ask-capella/types/ask-capella.types";
import { useChatInputFocus, useStoredConversation } from "@/features/ask-capella/hooks/use-chat-transcript";

const CONVERSATION_KEY = "capella:ask-ai:v1";
const MAX_STORED_MESSAGES = 20;
/** The API accepts up to 20 turns (and uses the last 10). */
const MAX_TURNS_SENT = 20;

/** The waiting bubble's words for what the assistant is doing right now. */
function progressText(progress: AskCapellaAiProgress, dict: ReturnType<typeof getDict>) {
  const words = dict.ask.ai.progress;
  switch (progress.step) {
    case "search":
      return words.search.replace("{query}", progress.query);
    case "details":
      return words.details.replace("{name}", progress.name);
    case "categories":
      return words.categories;
    case "cart":
      return words.cart;
    default:
      return words.browse;
  }
}

function errorText(error: unknown, dict: ReturnType<typeof getDict>) {
  if (error instanceof AskCapellaAiError && error.status === 503) return dict.ask.ai.unavailable;
  if (error instanceof AskCapellaAiError && error.status === 429) return dict.ask.ai.busy;
  return dict.ask.ai.failed;
}

/** The Ask AI tab: the conversation goes to the shop's AI assistant, which replies with text and cards. */
export function useCapellaAi({ lang, active }: { lang: Language; active: boolean }) {
  const dict = getDict(lang);
  const isAr = lang === "ar";
  // A signed-in customer's login goes with each question, so the assistant can read their saved bag.
  const { accessToken } = useAuth();
  const [messages, setMessages] = useStoredConversation<AskCapellaAiMessage>(CONVERSATION_KEY, MAX_STORED_MESSAGES);
  const [input, setInput] = useState("");
  const [requestPending, setRequestPending] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  // The answer that has just arrived is written out word by word; restored and older ones are shown whole.
  const [freshIndex, setFreshIndex] = useState<number | null>(null);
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

    const answerIndex = messages.length + 1;
    requestInFlight.current = true;
    setRequestPending(true);
    setInput("");
    setMessages((previous) => [...previous, { role: "user", text }]);

    void (async () => {
      try {
        const answer = await askCapellaAi(history, lang, { onProgress: (step) => setProgress(progressText(step, dict)), accessToken });
        startTransition(() => {
          // The thread can't change while a question is open (the field is disabled and New chat waits), so the answer lands right after the question.
          setFreshIndex(answerIndex);
          setMessages((previous) => [...previous, {
            role: "capella",
            text: answer.reply,
            results: { products: answer.products, categories: [], offers: answer.offers, collections: answer.collections },
            followUps: answer.followUps,
            customerService: answer.customerService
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
        setProgress(null);
      }
    })();
  }

  /** Starts over: the thread is cleared on screen and in storage, so the next question is sent on its own. */
  function newChat() {
    if (requestInFlight.current) return;
    setMessages([]);
    setFreshIndex(null);
    setInput("");
    inputRef.current?.focus();
  }

  return {
    ask,
    bottomRef,
    dict,
    freshIndex,
    input,
    inputRef,
    isAr,
    messages,
    newChat,
    pending,
    progress,
    send,
    setInput
  };
}

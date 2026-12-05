"use client";

import { useEffect, useRef, useState, type Dispatch, type RefObject, type SetStateAction } from "react";

// The overlay unmounts whenever it closes — including when a result link is clicked — so a thread cannot live only in component state or it is wiped the moment the customer opens something it found.
// Parking it in sessionStorage keeps it for the tab (close, browse the product, reopen, thread still there); session-scoped deliberately, since a thread is a browsing aid and messages can be personal.
function loadConversation<T>(key: string): T[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.sessionStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : null;
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    // Unparsable or storage blocked (private mode / disabled cookies): the chat still works, it just starts empty.
    return [];
  }
}

function saveConversation<T>(key: string, messages: T[], max: number) {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(key, JSON.stringify(messages.slice(-max)));
  } catch {
    // Over quota or storage blocked — nothing to do, the in-memory thread is fine.
  }
}

/** A chat thread kept in sessionStorage under `key`, capped at the last `max` messages. */
export function useStoredConversation<T>(key: string, max: number): [T[], Dispatch<SetStateAction<T[]>>] {
  // Starts empty and fills in after mount: reading storage during render would make the server and client markup disagree and trip hydration.
  const [messages, setMessages] = useState<T[]>([]);
  const restored = useRef(false);

  useEffect(() => {
    const stored = loadConversation<T>(key);
    restored.current = true;
    if (stored.length > 0) setMessages(stored);
  }, [key]);

  useEffect(() => {
    // Don't let the empty first render overwrite a stored thread.
    if (!restored.current) return;
    saveConversation(key, messages, max);
  }, [key, max, messages]);

  return [messages, setMessages];
}

/** Focus and scroll behaviour shared by the Ask Capella chats; `active` is false while the chat's tab is hidden. */
export function useChatInputFocus({
  active,
  inputRef,
  bottomRef,
  messages,
  pending,
  lastIsAnswer
}: {
  active: boolean;
  inputRef: RefObject<HTMLInputElement | null>;
  bottomRef: RefObject<HTMLDivElement | null>;
  messages: unknown[];
  pending: boolean;
  lastIsAnswer: boolean;
}) {
  // Autofocus only on devices with a fine pointer (mouse/trackpad); on touch, focusing on open would raise the on-screen keyboard before the user has read anything — let them tap the field themselves.
  useEffect(() => {
    if (!active) return;
    if (typeof window.matchMedia === "function" && window.matchMedia("(pointer: fine)").matches) {
      inputRef.current?.focus();
    }
  }, [active, inputRef]);

  useEffect(() => {
    if (!active) return;
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [active, bottomRef, messages, pending]);

  // The field is disabled while Capella answers, and a browser drops focus from an element it disables — leaving the user to click back in before every follow-up, so restore focus once an answer lands.
  // Only an answer qualifies: the user's own message renders first and focusing then would pull focus off the send button they just tapped and raise the keyboard over the reply, keeping the deliberate touch-device behaviour intact.
  // Only right after an answer lands (pending just ended): switching to a tab whose last message is an answer must not focus, or a phone raises its keyboard over half the chat.
  // "Awaiting" holds from the moment a question is pending until its answer shows, since the two can land in separate renders.
  const awaitingAnswer = useRef(false);
  useEffect(() => {
    if (!active) {
      // An answer that arrives while this tab is hidden doesn't take focus later, when the tab is opened.
      awaitingAnswer.current = false;
      return;
    }
    if (pending) {
      awaitingAnswer.current = true;
      return;
    }
    if (!awaitingAnswer.current || !lastIsAnswer) return;
    awaitingAnswer.current = false;
    inputRef.current?.focus();
  }, [active, inputRef, lastIsAnswer, messages, pending]);
}

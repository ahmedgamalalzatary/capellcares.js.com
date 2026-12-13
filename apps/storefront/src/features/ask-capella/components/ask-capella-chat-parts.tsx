"use client";

import type { ReactNode, RefObject } from "react";
import Image from "next/image";
import { replyDirection } from "@/features/ask-capella/lib/ask-capella-reply";

// One class per dot so each keeps its own stagger delay (0s / 0.2s / 0.4s).
const DOT_ANIMATIONS = [
  "animate-[ask-dot_1.2s_0s_ease-in-out_infinite]",
  "animate-[ask-dot_1.2s_0.2s_ease-in-out_infinite]",
  "animate-[ask-dot_1.2s_0.4s_ease-in-out_infinite]"
];

export function UserBubble({ text }: { text: string }) {
  return (
    <div className="flex justify-end animate-[ask-bubble-in_180ms_ease_both]">
      <div dir={replyDirection(text)} className="max-w-[75%] rounded-[18px] rounded-ee-[4px] bg-accent px-4 py-2.5 text-sm font-semibold ask-chat-font leading-[1.6] text-white">
        {text}
      </div>
    </div>
  );
}

export function CapellaBubble({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-end gap-2 animate-[ask-bubble-in_180ms_ease_both]">
      <div className="relative h-7 w-7 shrink-0 overflow-hidden rounded-full">
        <Image src="/capella logo2.png" alt="" fill sizes="28px" className="object-cover" />
      </div>
      <div className="max-w-[88%] rounded-[18px] rounded-es-[4px] border border-(--hairline) bg-white px-3 py-2.5 font-semibold ask-chat-font shadow-(--shadow-1)">
        {children}
      </div>
    </div>
  );
}

/** The waiting dots, with `label` beside them when the assistant says what it is doing. */
export function TypingBubble({ label }: { label?: string | null }) {
  return (
    <CapellaBubble>
      <div className="flex items-center gap-1.5 py-1">
        {DOT_ANIMATIONS.map((animation, i) => (
          <span key={i} className={`h-2 w-2 shrink-0 rounded-full bg-(--ink-3) ${animation}`} />
        ))}
        {label ? (
          <span role="status" className="ms-1.5 text-xs leading-normal text-(--ink-3)">
            {label}
          </span>
        ) : null}
      </div>
    </CapellaBubble>
  );
}

export function ChatInput({
  inputRef,
  value,
  onChange,
  onSend,
  placeholder,
  pending,
  isAr,
  maxLength
}: {
  inputRef: RefObject<HTMLInputElement | null>;
  value: string;
  onChange: (value: string) => void;
  onSend: () => void;
  placeholder: string;
  pending: boolean;
  isAr: boolean;
  /** The longest message the panel's endpoint accepts, if it has a limit. */
  maxLength?: number;
}) {
  return (
    <div className="shrink-0 bg-canvas px-4 py-3">
      <form
        onSubmit={(e) => { e.preventDefault(); onSend(); }}
        className="flex items-center gap-2 rounded-(--radius-pill) bg-surface px-4 py-2"
      >
        <input
          ref={inputRef}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          maxLength={maxLength}
          // Typing follows the language typed (Arabic right-to-left, English left-to-right). The field stays writable while an answer is awaited; only sending waits.
          dir="auto"
          className="min-w-0 flex-1 border-0 bg-transparent text-base font-semibold ask-chat-font text-ink outline-none placeholder:text-(--ink-3) disabled:opacity-50 sm:text-sm"
        />
        <button
          type="submit"
          disabled={!value.trim() || pending}
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-accent text-white transition-opacity disabled:opacity-30"
        >
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            {isAr ? <path d="M5 12h14M5 12l7-7M5 12l7 7" /> : <path d="M19 12H5M19 12l-7-7M19 12l-7 7" />}
          </svg>
        </button>
      </form>
    </div>
  );
}

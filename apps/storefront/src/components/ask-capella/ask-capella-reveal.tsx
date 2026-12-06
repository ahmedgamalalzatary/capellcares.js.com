"use client";

import { useEffect, useState, type ReactNode } from "react";

const MS_PER_WORD = 30;

function prefersReducedMotion() {
  // No matchMedia (old browsers, tests): show everything at once.
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return true;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * The assistant's reply, written out word by word when it has just arrived (`animate`), and shown whole otherwise.
 * The answer arrives complete; the reveal is only how it is shown. Screen readers get the whole text at once.
 * `children`, when given, is what shows once the reveal is done (the same text with its links); `dir` is the text's own direction.
 */
export function RevealText({ text, animate, className, dir, children }: {
  text: string;
  animate: boolean;
  className?: string;
  dir?: "rtl" | "ltr";
  children?: ReactNode;
}) {
  // Split on spaces but keep them, so line breaks and spacing come out exactly as written.
  const words = text.split(/(\s+)/);
  const [shown, setShown] = useState(() => (animate && !prefersReducedMotion() ? 1 : words.length));

  useEffect(() => {
    if (shown >= words.length) return;
    const timer = setTimeout(() => setShown((count) => Math.min(words.length, count + 2)), MS_PER_WORD);
    return () => clearTimeout(timer);
  }, [shown, words.length]);

  const done = shown >= words.length;
  return (
    <p className={className} dir={dir}>
      <span data-testid="reveal-text" aria-hidden={done ? undefined : true}>{done ? children ?? text : words.slice(0, shown).join("")}</span>
      {!done && <span className="sr-only">{text}</span>}
    </p>
  );
}

"use client";

import { useEffect, type RefObject } from "react";

const FOCUSABLE = "a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex=\"-1\"])";

/** What Tab can reach inside the container, skipping anything in a hidden part (such as an inactive tab panel). */
function focusables(container: HTMLElement) {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((element) => !element.closest("[hidden]"));
}

/**
 * While `active`, Tab and Shift+Tab cycle inside the container instead of reaching the page behind a modal.
 * When it stops (or unmounts), focus goes to `returnTo` if given, else back to whatever had it before, if that is still on the page
 * (`returnTo` matters where a click doesn't focus the button clicked, as in Safari).
 * Call it before any effect that moves focus into the container, so the element to return to is recorded first.
 */
export function useFocusTrap(ref: RefObject<HTMLElement | null>, active: boolean, returnTo?: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const container = ref.current;
    if (!active || !container) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Tab") return;
      const items = focusables(container);
      const current = document.activeElement;
      if (items.length === 0) {
        event.preventDefault();
        container.focus();
        return;
      }
      const first = items[0]!;
      const last = items[items.length - 1]!;
      const outside = !container.contains(current);
      if (event.shiftKey && (outside || current === first || current === container)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (outside || current === last)) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      const target = returnTo?.current ?? previous;
      if (target?.isConnected) target.focus();
    };
  }, [active, ref, returnTo]);
}

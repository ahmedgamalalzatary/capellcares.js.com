"use client";

import { useEffect } from "react";

/**
 * While `active`, the page behind a full-screen panel can't scroll under the finger.
 * Both <html> and <body> are locked: globals.css gives <html> `overflow-x: clip`, so a lock on <body> alone never reaches the page's own scroll.
 * Whatever was set before is put back, so an outer lock (a drawer, a modal) survives this one ending.
 */
export function usePageScrollLock(active: boolean) {
  useEffect(() => {
    if (!active) return;
    const html = document.documentElement;
    const body = document.body;
    const previous = { html: html.style.overflow, body: body.style.overflow, overscroll: html.style.overscrollBehavior };
    html.style.overflow = "hidden";
    body.style.overflow = "hidden";
    html.style.overscrollBehavior = "none";
    return () => {
      html.style.overflow = previous.html;
      body.style.overflow = previous.body;
      html.style.overscrollBehavior = previous.overscroll;
    };
  }, [active]);
}

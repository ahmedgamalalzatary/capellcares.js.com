"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";

const WIDTH_KEY = "capella:ask:dock-width";
const DEFAULT_WIDTH = 400;
export const MIN_DOCK_WIDTH = 300;
const KEY_STEP = 16;

/** The widest the panel may be right now: half the window, so the page always keeps the other half. */
export function maxDockWidth() {
  return Math.max(MIN_DOCK_WIDTH, Math.floor(document.documentElement.clientWidth / 2));
}

function clamp(width: number) {
  return Math.round(Math.min(maxDockWidth(), Math.max(MIN_DOCK_WIDTH, width)));
}

function loadWidth() {
  try {
    const stored = Number(window.localStorage.getItem(WIDTH_KEY));
    return stored > 0 ? stored : DEFAULT_WIDTH;
  } catch {
    return DEFAULT_WIDTH;
  }
}

function saveWidth(width: number) {
  try {
    window.localStorage.setItem(WIDTH_KEY, String(width));
  } catch {
    // Storage blocked: the width just isn't remembered.
  }
}

const isRtl = (element: Element) => element.closest("[dir]")?.getAttribute("dir") === "rtl";

/**
 * The docked panel's width, set by dragging (or arrow keys on) the handle on its inner edge.
 * It lives in the `--ask-dock-width` property on <html>, which sizes the panel and the room the page leaves for it, and is remembered between visits.
 */
export function useAskDockWidth() {
  // The overlay only mounts on the client, after the button is clicked, so reading storage here can't trip hydration.
  const [width, setWidth] = useState(() => clamp(loadWidth()));
  const dragging = useRef(false);
  const latest = useRef(width);

  useEffect(() => {
    document.documentElement.style.setProperty("--ask-dock-width", `${width}px`);
  }, [width]);

  // A narrower window can't keep a wide panel: it shrinks to leave the page its room (the saved width is kept for a wider window).
  useEffect(() => {
    const fit = () => setWidth((current) => clamp(current));
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, []);

  useEffect(() => () => {
    document.documentElement.style.removeProperty("--ask-dock-width");
    document.documentElement.removeAttribute("data-ask-resizing");
  }, []);

  function resize(next: number, save: boolean) {
    const clamped = clamp(next);
    latest.current = clamped;
    setWidth(clamped);
    if (save) saveWidth(clamped);
  }

  function onPointerDown(event: PointerEvent<HTMLElement>) {
    event.preventDefault();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    dragging.current = true;
    // While dragging, the page follows the pointer directly instead of easing after it.
    document.documentElement.setAttribute("data-ask-resizing", "");
  }

  function onPointerMove(event: PointerEvent<HTMLElement>) {
    if (!dragging.current) return;
    // The panel hugs the end edge: the right in English, the left in Arabic.
    const next = isRtl(event.currentTarget) ? event.clientX : document.documentElement.clientWidth - event.clientX;
    resize(next, false);
  }

  function onPointerUp(event: PointerEvent<HTMLElement>) {
    if (!dragging.current) return;
    dragging.current = false;
    event.currentTarget.releasePointerCapture?.(event.pointerId);
    document.documentElement.removeAttribute("data-ask-resizing");
    saveWidth(latest.current);
  }

  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    // Moving the handle away from the panel's edge widens it: left in English, right in Arabic.
    const widen = isRtl(event.currentTarget) ? "ArrowRight" : "ArrowLeft";
    const narrow = widen === "ArrowLeft" ? "ArrowRight" : "ArrowLeft";
    let next: number | null = null;
    if (event.key === widen) next = width + KEY_STEP;
    else if (event.key === narrow) next = width - KEY_STEP;
    else if (event.key === "Home") next = MIN_DOCK_WIDTH;
    else if (event.key === "End") next = maxDockWidth();
    if (next == null) return;
    event.preventDefault();
    resize(next, true);
  }

  return { width, handlers: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: onPointerUp, onKeyDown } };
}

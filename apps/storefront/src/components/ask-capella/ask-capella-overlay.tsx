"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { getDict } from "@capella/shared";
import { MIN_DOCK_WIDTH, maxDockWidth, useAskDockWidth } from "../../hooks/use-ask-dock-width";
import { useCapellaAi } from "../../hooks/use-capella-ai";
import { useFocusTrap } from "../../hooks/use-focus-trap";
import { useMediaQuery } from "../../hooks/use-media-query";
import type { AskCapellaOverlayProps, AskCapellaTab } from "../../types/ask-capella.types";
import { AskCapellaAiPanel } from "./ask-capella-ai-panel";
import { AskCapellaSearchPanel } from "./ask-capella-search-panel";

const TAB_KEY = "capella:ask:tab";
const TABS: AskCapellaTab[] = ["ai", "search"];
/** Below this width the panel covers the whole screen, so it acts as a modal dialog. */
const FULL_SCREEN_QUERY = "(max-width: 639px)";
/** From this width the panel docks as a side column (Tailwind's xl); below it, the page would be too narrow beside a 400px panel. */
const DOCKED_QUERY = "(min-width: 1280px)";

// The overlay only ever mounts on the client (after the button is clicked), so reading the remembered tab while rendering cannot trip hydration.
function loadTab(): AskCapellaTab {
  try {
    return window.sessionStorage.getItem(TAB_KEY) === "search" ? "search" : "ai";
  } catch {
    return "ai";
  }
}

function saveTab(tab: AskCapellaTab) {
  try {
    window.sessionStorage.setItem(TAB_KEY, tab);
  } catch {
    // Storage blocked — the tab just isn't remembered.
  }
}

export function AskCapellaOverlay({ lang, onClose }: AskCapellaOverlayProps) {
  const dict = getDict(lang);
  const [tab, setTab] = useState<AskCapellaTab>(loadTab);
  // The AI chat's state lives here so the header can offer New chat beside the close button.
  const aiChat = useCapellaAi({ lang, active: tab === "ai" });
  const canStartNewChat = tab === "ai" && aiChat.messages.length > 0 && !aiChat.pending;
  const dock = useAskDockWidth();
  // Full screen on phones: the page behind is covered, so the panel is a modal dialog and Tab stays inside it. Floating or docked, the page stays usable.
  const fullScreen = useMediaQuery(FULL_SCREEN_QUERY);
  const panelRef = useRef<HTMLDivElement>(null);
  useFocusTrap(panelRef, fullScreen);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  // On phones the panel covers the whole screen, so the page behind it must not scroll under the finger.
  useEffect(() => {
    if (!window.matchMedia?.("(max-width: 639px)").matches) return;
    const { overflow } = document.body.style;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = overflow;
    };
  }, []);

  // On wide screens the panel docks beside the page instead of floating over it: the page narrows to make room (see `data-ask-docked` in globals.css), and gets it back on close.
  useEffect(() => {
    const wide = window.matchMedia?.(DOCKED_QUERY);
    if (!wide) return;
    const root = document.documentElement;
    const sync = () => {
      if (wide.matches) root.setAttribute("data-ask-docked", "");
      else root.removeAttribute("data-ask-docked");
    };
    sync();
    wide.addEventListener?.("change", sync);
    return () => {
      wide.removeEventListener?.("change", sync);
      root.removeAttribute("data-ask-docked");
    };
  }, []);

  function selectTab(next: AskCapellaTab) {
    setTab(next);
    saveTab(next);
  }

  return (
    // Full screen on phones; a floating panel in the corner from sm; a full-height column docked beside the page from xl.
    <div className="fixed inset-0 z-60 flex items-end justify-end pointer-events-none sm:p-6 xl:p-0">
      <div
        ref={panelRef}
        {...(fullScreen ? { role: "dialog", "aria-modal": true, "aria-label": dict.ask.assistant } : {})}
        className="pointer-events-auto relative flex h-dvh w-full flex-col overflow-hidden bg-surface pb-[env(safe-area-inset-bottom)] animate-[ask-slide-up_260ms_cubic-bezier(0.16,1,0.3,1)_both] sm:h-144 sm:max-h-[calc(100dvh-3rem)] sm:w-96 sm:rounded-lg sm:border sm:border-(--hairline) sm:pb-0 sm:shadow-(--shadow-2) xl:h-dvh xl:max-h-none xl:w-(--ask-dock-width,25rem) xl:animate-[ask-dock-in_260ms_cubic-bezier(0.16,1,0.3,1)_both] xl:rounded-none xl:border-y-0 xl:border-e-0 xl:shadow-none"
      >
        {/* Drag handle on the docked panel's inner edge (wide screens only): drag, or use the arrow keys, to make the chat wider or narrower. */}
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label={dict.ask.resize}
          aria-valuenow={dock.width}
          aria-valuemin={MIN_DOCK_WIDTH}
          aria-valuemax={maxDockWidth()}
          tabIndex={0}
          {...dock.handlers}
          className="absolute inset-y-0 start-0 z-10 hidden w-1.5 cursor-col-resize touch-none transition-colors hover:bg-accent/25 focus-visible:bg-accent/40 focus-visible:outline-none xl:block"
        />

        {/* Header */}
        <div className="shrink-0 bg-canvas px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-3 sm:pt-4">
          <div className="flex items-center gap-3">
            <div className="relative h-8 w-8 shrink-0 overflow-hidden rounded-full">
              <Image src="/capella logo2.png" alt="Capella" fill sizes="32px" className="object-cover" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-[#67645f]">
                {dict.ask.assistant}
              </p>
            </div>
            {/* New chat and close sit together, closer than the gap after the title. */}
            <div className="flex shrink-0 items-center gap-1.5">
              {canStartNewChat && (
                <button
                  type="button"
                  onClick={aiChat.newChat}
                  aria-label={dict.ask.ai.newChat}
                  title={dict.ask.ai.newChat}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-black/5 text-[#67645f] transition-colors hover:bg-surface sm:h-7 sm:w-7"
                >
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true">
                    <path d="M12 5v14M5 12h14" />
                  </svg>
                </button>
              )}
              <button
                onClick={onClose}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-black/5 text-[#67645f] transition-colors hover:bg-surface sm:h-7 sm:w-7"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                  <path d="M18 6 6 18M6 6l12 12" />
                </svg>
              </button>
            </div>
          </div>

          <div role="tablist" aria-label={dict.ask.tabs.label} className="mt-3 flex gap-1 rounded-(--radius-pill) bg-surface p-1">
            {TABS.map((key) => (
              <button
                key={key}
                id={`ask-capella-tab-${key}`}
                type="button"
                role="tab"
                aria-selected={tab === key}
                aria-controls={`ask-capella-panel-${key}`}
                onClick={() => selectTab(key)}
                className={`flex-1 rounded-(--radius-pill) px-3 py-1.5 text-xs font-semibold transition-colors ${
                  tab === key ? "bg-accent text-white" : "text-(--ink-2) hover:bg-black/5"
                }`}
              >
                {dict.ask.tabs[key]}
              </button>
            ))}
          </div>
        </div>

        {/* Both panels stay mounted so an answer still lands while its tab is hidden; only the active one is shown. */}
        {TABS.map((key) => (
          <div
            key={key}
            id={`ask-capella-panel-${key}`}
            role="tabpanel"
            aria-labelledby={`ask-capella-tab-${key}`}
            hidden={tab !== key}
            className="flex min-h-0 flex-1 flex-col"
          >
            {key === "search"
              ? <AskCapellaSearchPanel lang={lang} active={tab === "search"} onClose={onClose} />
              : <AskCapellaAiPanel lang={lang} chat={aiChat} onClose={onClose} />}
          </div>
        ))}
      </div>
    </div>
  );
}

"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { getDict } from "@capella/shared";
import { useCapellaAi } from "../../hooks/use-capella-ai";
import type { AskCapellaOverlayProps, AskCapellaTab } from "../../types/ask-capella.types";
import { AskCapellaAiPanel } from "./ask-capella-ai-panel";
import { AskCapellaSearchPanel } from "./ask-capella-search-panel";

const TAB_KEY = "capella:ask:tab";
const TABS: AskCapellaTab[] = ["ai", "search"];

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

  function selectTab(next: AskCapellaTab) {
    setTab(next);
    saveTab(next);
  }

  return (
    // Full screen on phones; a floating panel in the corner from the sm breakpoint up.
    <div className="fixed inset-0 z-60 flex items-end justify-end pointer-events-none sm:p-6">
      <div
        className="pointer-events-auto flex h-dvh w-full flex-col overflow-hidden bg-surface pb-[env(safe-area-inset-bottom)] animate-[ask-slide-up_260ms_cubic-bezier(0.16,1,0.3,1)_both] sm:h-144 sm:max-h-[calc(100dvh-3rem)] sm:w-96 sm:rounded-lg sm:border sm:border-(--hairline) sm:pb-0 sm:shadow-(--shadow-2)"
      >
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

"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { getDict } from "@capella/shared";
import type { AskCapellaOverlayProps, AskCapellaTab } from "../../types/ask-capella.types";
import { AskCapellaAiPanel } from "./ask-capella-ai-panel";
import { AskCapellaSearchPanel } from "./ask-capella-search-panel";

const TAB_KEY = "capella:ask:tab";
const TABS: AskCapellaTab[] = ["search", "ai"];

// The overlay only ever mounts on the client (after the button is clicked), so reading the remembered tab while rendering cannot trip hydration.
function loadTab(): AskCapellaTab {
  try {
    return window.sessionStorage.getItem(TAB_KEY) === "ai" ? "ai" : "search";
  } catch {
    return "search";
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

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  function selectTab(next: AskCapellaTab) {
    setTab(next);
    saveTab(next);
  }

  return (
    <div className="fixed inset-0 z-60 flex items-end justify-end p-4 sm:p-6 pointer-events-none">
      <div
        className="pointer-events-auto flex w-72 max-w-[calc(100vw-2rem)] h-112 max-h-[calc(100dvh-2rem)] flex-col overflow-hidden rounded-lg border border-(--hairline) bg-surface shadow-(--shadow-2) animate-[ask-slide-up_260ms_cubic-bezier(0.16,1,0.3,1)_both] sm:w-96 sm:h-144 sm:max-h-[calc(100dvh-3rem)]"
      >
        {/* Header */}
        <div className="shrink-0 bg-canvas px-5 pt-4 pb-3">
          <div className="flex items-center gap-3">
            <div className="relative h-8 w-8 shrink-0 overflow-hidden rounded-full">
              <Image src="/capella logo2.png" alt="Capella" fill sizes="32px" className="object-cover" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-[#67645f]">
                {dict.ask.assistant}
              </p>
            </div>
            <button
              onClick={onClose}
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[#67645f] transition-colors hover:bg-black/5"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                <path d="M18 6 6 18M6 6l12 12" />
              </svg>
            </button>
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
              : <AskCapellaAiPanel lang={lang} active={tab === "ai"} onClose={onClose} />}
          </div>
        ))}
      </div>
    </div>
  );
}

import type { Language } from "@capella/shared";
import type { StorefrontSearchResults } from "@/features/search/lib/storefront-search";

export interface AskCapellaOverlayProps {
  lang: Language;
  onClose: () => void;
}

export type AskCapellaResults = StorefrontSearchResults;

export type AskCapellaTab = "search" | "ai";

/** The AI tab's thread; a failed answer is kept for display (error) but never sent back to the assistant. */
export type AskCapellaAiMessage =
  | { role: "user"; text: string }
  | { role: "capella"; text: string; results: AskCapellaResults; followUps?: string[]; customerService?: boolean; error?: boolean };

export type AskCapellaMessage =
  | { role: "user"; text: string }
  | { role: "capella"; results: AskCapellaResults; query: string; error?: boolean; errorMessage?: string };

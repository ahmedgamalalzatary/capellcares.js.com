import type { ReactNode } from "react";
import type { Language } from "@capella/shared";
import "./globals.css";
import { dir } from "@capella/shared";
import { cn } from "@/shared/lib/utils";
import { buildRootMetadata } from "@/server/seo";

export const metadata = buildRootMetadata();

export function Document({ children, lang }: { children: ReactNode; lang: Language }) {
  return (
    <html lang={lang} dir={dir(lang)} data-scroll-behavior="smooth" suppressHydrationWarning className={cn("font-sans")}>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          href="https://fonts.googleapis.com/css2?family=Lobster&family=Cormorant+Garamond:ital,wght@0,400;0,500;0,600;0,700;1,400;1,500;1,600&family=Playfair+Display:ital,wght@0,400;0,500;0,600;0,700;1,400;1,500&family=Roboto:ital,wght@0,100..900;1,100..900&family=Tajawal:wght@300;400;500;700;800&display=swap"
          rel="stylesheet"
        />
      </head>
      <body suppressHydrationWarning>{children}</body>
    </html>
  );
}

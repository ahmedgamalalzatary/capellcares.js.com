import type { ReactNode } from "react";
import { Document } from "../document";
export { metadata } from "../document";

export default function RootLayout({ children }: { children: ReactNode }) {
  return <Document lang="ar">{children}</Document>;
}

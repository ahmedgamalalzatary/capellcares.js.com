import { resolve } from "node:path";
import type { NextConfig } from "next";
import { loadWorkspaceEnv } from "@capella/shared/config/workspace-env";
import { webSecurityHeaders } from "@capella/shared/config/security-headers";

loadWorkspaceEnv();

const isNonProduction = process.env.NODE_ENV !== "production";

function isAllowedImageCandidate(candidate: string) {
  try {
    const url = new URL(candidate);
    return isNonProduction || url.hostname !== "localhost";
  } catch {
    return false;
  }
}

function resolveRemotePatterns() {
  const candidates = [
    process.env.NEXT_PUBLIC_API_URL?.trim(),
    isNonProduction ? "http://localhost:4000" : null
  ].filter((value): value is string => Boolean(value) && isAllowedImageCandidate(value));

  const unique = new Map<string, NonNullable<NextConfig["images"]>["remotePatterns"][number]>();

  for (const candidate of candidates) {
    try {
      const url = new URL(candidate);
      const key = `${url.protocol}//${url.hostname}:${url.port}`;
      unique.set(key, {
        protocol: url.protocol.replace(":", "") as "http" | "https",
        hostname: url.hostname,
        port: url.port,
        pathname: "/uploads/**"
      });
    } catch {
      continue;
    }
  }

  return Array.from(unique.values());
}

const nextConfig: NextConfig = {
  output: "standalone",
  outputFileTracingRoot: resolve(process.cwd(), "..", ".."),
  reactStrictMode: true,
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: webSecurityHeaders }];
  },
  images: {
    dangerouslyAllowLocalIP: isNonProduction,
    // 30 days (Next.js default: 4 hours, which kept converting the same photos). Uploads get a new name every time; a file in public/ must be renamed when it changes, because browsers keep it this long too.
    minimumCacheTTL: 60 * 60 * 24 * 30,
    remotePatterns: resolveRemotePatterns()
  },
  env: {
    NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL
  },
  transpilePackages: ["@capella/shared"],
  typedRoutes: false,
  webpack: (config) => {
    config.resolve.extensionAlias = {
      ".js": [".ts", ".tsx", ".js"],
      ".mjs": [".mts", ".mjs"]
    };
    return config;
  }
};

export default nextConfig;

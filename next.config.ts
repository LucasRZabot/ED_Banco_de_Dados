import type { NextConfig } from "next";
import { GROK_BUILD_ACTION_ORIGINS } from "./src/lib/auth-public-host";
import { securityHeaders } from "./src/lib/security-headers";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  output: "standalone",
  experimental: {
    serverActions: {
      bodySizeLimit: "20mb",
      // Origin is *.apps.grok.bot; X-Forwarded-Host is the Vercel deployment.
      allowedOrigins: [...GROK_BUILD_ACTION_ORIGINS],
    },
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: securityHeaders(process.env.NODE_ENV === "production"),
      },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;

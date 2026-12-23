import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Pin the workspace root to this folder (a stray lockfile higher up would otherwise be picked).
  turbopack: { root: __dirname },
  outputFileTracingRoot: __dirname,
  // The training dataset and sample emails are read from disk by the API routes.
  outputFileTracingIncludes: {
    "/api/**": ["./data/processed/messages.csv", "./samples/*.eml"],
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "no-referrer" },
        ],
      },
    ];
  },
};

export default nextConfig;

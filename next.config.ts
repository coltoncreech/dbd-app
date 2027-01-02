import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["@electric-sql/pglite", "pg"],
  devIndicators: false,
  async headers() {
    const noStore = [{ key: "Cache-Control", value: "private, no-store" }];
    return [
      { source: "/login", headers: noStore },
      { source: "/api/auth/status", headers: noStore },
      { source: "/api/auth/google", headers: noStore },
      { source: "/api/auth/callback", headers: noStore },
      { source: "/sw.js", headers: noStore },
    ];
  },
};

export default nextConfig;

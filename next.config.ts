import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["@prisma/client", "@prisma/adapter-pg", "pg"],
  experimental: { proxyClientMaxBodySize: "200mb" },
};

export default nextConfig;

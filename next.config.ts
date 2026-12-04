import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  outputFileTracingIncludes: {
    "/": ["./data/**/*"],
    "/api/air-status": ["./data/**/*"],
    "/api/safety-status": ["./data/**/*"],
  },
};

export default nextConfig;

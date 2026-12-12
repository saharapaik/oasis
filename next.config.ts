import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  // @sparticuz/chromium 은 바이너리(bin/) 를 상대경로로 찾기 때문에 번들링하면 안 된다.
  serverExternalPackages: ["@sparticuz/chromium", "puppeteer-core"],
};

export default nextConfig;

import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  // @sparticuz/chromium 은 바이너리(bin/) 를 상대경로로 찾기 때문에 번들링하면 안 된다.
  serverExternalPackages: ["@sparticuz/chromium", "puppeteer-core"],
  // Vercel 빌드의 파일 추적기가 chromium 바이너리를 자동으로 못 찾아서 명시적으로 포함시킨다.
  outputFileTracingIncludes: {
    "/api/test-pdf": ["./node_modules/@sparticuz/chromium/bin/**"],
    "/api/apply/approve": ["./node_modules/@sparticuz/chromium/bin/**", "./assets/**"],
  },
};

export default nextConfig;

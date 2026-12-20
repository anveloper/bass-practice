import type { NextConfig } from "next";

// Served as a GitHub Pages project page: https://anveloper.dev/bass-practice/
const basePath = "/bass-practice";

const nextConfig: NextConfig = {
  output: "export",
  basePath,
  trailingSlash: true,
  images: { unoptimized: true },
  env: { NEXT_PUBLIC_BASE_PATH: basePath },
};

export default nextConfig;

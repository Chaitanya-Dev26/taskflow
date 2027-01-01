import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Plain HTML, CSS and JS in out/: the site can be hosted anywhere, without a server.
  output: "export",
  // Writes /pricing as pricing/index.html, which every static host finds without extra rules.
  trailingSlash: true,
  // A static export has no image server; the files in public/ are already sized and compressed.
  images: { unoptimized: true },
  // Without this, "npm run dev" opened as 127.0.0.1 instead of localhost shows a page that ignores clicks.
  allowedDevOrigins: ["127.0.0.1"],
  // Hides the round "N" badge that "npm run dev" puts on top of the page.
  devIndicators: false,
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

/** @type {import('next').NextConfig} */
module.exports = {
  reactStrictMode: true,
  // Each client store run on this machine (front/start-store.ps1) builds into its own folder, next to Arisma's .next.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // The Docker image (Dockerfile) builds a self-contained server; local work keeps the usual `next start`.
  output: process.env.NEXT_OUTPUT === "standalone" ? "standalone" : undefined,
  // Local payment tests: Wompi refuses localhost as a return address, so stores are opened at <store>.localhost.
  allowedDevOrigins: ["arisma.localhost", "*.localhost"],
  // Photos are served as WebP at the width each screen needs (modules/shared/ui/optimized-image.ts) and cached for 30
  // days. Historical product photos still live on the WordPress site until the media migration; the hosts here must
  // match OPTIMIZED_HOSTS in that file.
  // the store's error pages run in a sandboxed frame (modules/shared/ui/error-frame.tsx): its fonts load from another origin
  async headers() {
    // The hero's images and videos carry their version in the address (?v=…, raised whenever the file changes), so
    // browsers and Cloudflare keep them a year: someone coming back does not download the story again. Files without a
    // version (posters, product cut-outs) keep the default.
    const yearLong = [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }]
    return [
      { source: "/_next/static/media/:path*", headers: [{ key: "Access-Control-Allow-Origin", value: "*" }] },
      { source: "/scroll-world/cuadros/:path*", headers: yearLong },
      { source: "/scroll-world/:file(.+\\.mp4)", headers: yearLong },
    ]
  },
  images: {
    formats: ["image/webp"],
    // photos are shown sharp: 90 instead of the default 75, which left visible blocks on product photos
    qualities: [90],
    // a year: each photo has its own address that never changes, so the resized copies (and Cloudflare) can keep it
    minimumCacheTTL: 60 * 60 * 24 * 365,
    remotePatterns: [{ protocol: "https", hostname: "arisma.com.co", pathname: "/**" }],
  },
}

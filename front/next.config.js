const { createHash } = require("node:crypto")
const { readdirSync, readFileSync, statSync } = require("node:fs")
const { join } = require("node:path")

// Fingerprint of each of the store's own image files (modules/shared/domain/asset-url.ts puts it in their address as
// ?v=…), so they can be cached a year and a changed file still shows at once. The hero's numbered images carry their
// own version (domain/showcase.ts) and are left out, as is the old copy of the catalogs (public/catalogos, not served).
const ASSET_DIRS = ["brand", "scroll-world", "home", "catalog"]
const SKIP = /^(cuadros|cuadros-vertical|cuadros-movil)$/
function assetVersions() {
  const out = {}
  const walk = (dir, web) => {
    for (const name of readdirSync(dir)) {
      const file = join(dir, name)
      if (statSync(file).isDirectory()) { if (!SKIP.test(name)) walk(file, `${web}/${name}`); continue }
      out[`${web}/${name}`] = createHash("sha1").update(readFileSync(file)).digest("hex").slice(0, 10)
    }
  }
  const pub = join(__dirname, "public")
  for (const dir of ASSET_DIRS) walk(join(pub, dir), `/${dir}`)
  for (const name of readdirSync(pub)) if (/\.(png|jpe?g|webp|svg)$/.test(name)) out[`/${name}`] = createHash("sha1").update(readFileSync(join(pub, name))).digest("hex").slice(0, 10)
  return out
}

/** @type {import('next').NextConfig} */
module.exports = {
  env: { NEXT_PUBLIC_ASSET_VERSIONS: JSON.stringify(assetVersions()) },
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
    // The store's image files carry a version in their address (?v=…: a fingerprint of the file, or the hero's own
    // number), so browsers and Cloudflare keep them a year: someone coming back does not download them again, and a
    // changed file gets a new address. Asked without a version they keep the default (checked on every visit).
    const yearLong = [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }]
    const versioned = [{ type: "query", key: "v" }]
    return [
      { source: "/_next/static/media/:path*", headers: [{ key: "Access-Control-Allow-Origin", value: "*" }] },
      { source: "/:dir(brand|scroll-world|home|catalog)/:path*", has: versioned, headers: yearLong },
      { source: "/:file([^/]+\\.(?:png|jpe?g|webp|svg))", has: versioned, headers: yearLong },
    ]
  },
  images: {
    formats: ["image/webp"],
    // photos are shown sharp: 90 instead of the default 75, which left visible blocks on product photos
    qualities: [90],
    // a year: each photo has its own address that never changes, so the resized copies (and Cloudflare) can keep it
    minimumCacheTTL: 60 * 60 * 24 * 365,
    remotePatterns: [{ protocol: "https", hostname: "arisma.com.co", pathname: "/**" }],
    // the store's own files are asked with their version (?v=…, see assetVersions above)
    localPatterns: [{ pathname: "/**" }],
  },
}

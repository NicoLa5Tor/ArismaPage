// The store's own image files (public/brand, public/scroll-world, public/home, public/catalog…) are kept a year by
// browsers and Cloudflare. So that a changed file is still seen at once, its address carries a fingerprint of its
// contents (?v=…): next.config.js reads every file when the site is built and passes the fingerprints here. A file that
// changes gets a new address; one that does not keeps its address and stays cached.
const versions: Record<string, string> = JSON.parse(process.env.NEXT_PUBLIC_ASSET_VERSIONS || "{}")

/** The address of a file in public/ with its fingerprint, or as it is when it is not one of those files. */
export function assetUrl(path: string): string {
  if (!path || path.includes("?")) return path
  const version = versions[path]
  return version ? `${path}?v=${version}` : path
}

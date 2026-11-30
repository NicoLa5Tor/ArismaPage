import { NextRequest } from "next/server"

// Read-only window onto the backend's catalogs (/catalogos): their pages, text, search and uploaded files. GET only, fixed host.
export async function GET(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  const { path } = await context.params
  const base = process.env.ARISMA_ADMIN_API_URL || "http://127.0.0.1:9001"
  const url = new URL(`/api/public/catalogs/${path.map(encodeURIComponent).join("/")}`, base)
  url.search = request.nextUrl.search
  try {
    const response = await fetch(url, { cache: "no-store", redirect: "manual" })
    const headers = new Headers({ "Cache-Control": response.headers.get("cache-control") ?? "no-cache" })
    for (const name of ["content-type", "content-length", "content-disposition"]) {
      const value = response.headers.get(name)
      if (value) headers.set(name, value)
    }
    return new Response(response.body, { status: response.status, headers })
  } catch {
    return Response.json({ error: "Catálogos no disponibles" }, { status: 503 })
  }
}

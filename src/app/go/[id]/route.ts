import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { session, setSession, ServiceError } from "@/lib/supabase/server";
import { applicationOrigin } from "@/lib/env.mjs";
// Counts the visit, then sends the member to an approved partner link.
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const go = (url: string | URL) => {
    const response = NextResponse.redirect(url, 303);
    response.headers.set("Cache-Control", "no-store");
    return response;
  };
  const origin = applicationOrigin(request.nextUrl.origin);
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) return new NextResponse("Link not found.", { status: 404 });
  try {
    const s = await session(request),
      target = await s.client.rpc<string | null>("open_link", {
        link: id.data,
      });
    const response = target
      ? go(target)
      : new NextResponse("This link is no longer available.", { status: 404 });
    if (s.tokens) setSession(response, s.tokens);
    return response;
  } catch (e) {
    if (e instanceof ServiceError && e.status === 401)
      return go(new URL("/login", origin));
    return new NextResponse("This link could not be opened. Try again.", {
      status: 503,
    });
  }
}

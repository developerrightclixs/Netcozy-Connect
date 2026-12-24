import { NextRequest, NextResponse } from "next/server";
import { session, setSession } from "@/lib/supabase/server";
import { failure } from "@/features/real-estate/server-error";
export async function GET(request: NextRequest) {
  try {
    const s = await session(request);
    const response = NextResponse.json(
      await s.client.rpc("login_history", {
        everyone: request.nextUrl.searchParams.has("everyone"),
      }),
      { headers: { "Cache-Control": "private, no-store" } },
    );
    if (s.tokens) setSession(response, s.tokens);
    return response;
  } catch (e) {
    return failure(e);
  }
}

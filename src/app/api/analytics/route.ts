import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { session, setSession } from "@/lib/supabase/server";
import { failure } from "@/features/real-estate/server-error";
import { periods } from "@/features/analytics/domain";
export async function GET(request: NextRequest) {
  try {
    const query = request.nextUrl.searchParams;
    const days = z.coerce
      .number()
      .pipe(z.literal(periods))
      .parse(query.get("days") ?? 30);
    const s = await session(request);
    const response = NextResponse.json(
      await s.client.rpc("analytics", {
        days,
        everyone: query.has("everyone"),
      }),
      { headers: { "Cache-Control": "private, no-store" } },
    );
    if (s.tokens) setSession(response, s.tokens);
    return response;
  } catch (e) {
    return failure(e);
  }
}

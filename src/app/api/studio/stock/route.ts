import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { failure } from "@/features/real-estate/server-error";
import { session, setSession } from "@/lib/supabase/server";
import { searchStock } from "@/integrations/stock/pexels";

export async function GET(request: NextRequest) {
  try {
    const s = await session(request);
    const params = request.nextUrl.searchParams;
    const query = z.string().trim().min(2).max(100).parse(params.get("q"));
    const kind = z.enum(["photo", "video"]).parse(params.get("kind"));
    const items = await searchStock(query, kind);
    const response = NextResponse.json(
      { items },
      { headers: { "Cache-Control": "private, no-store" } },
    );
    if (s.tokens) setSession(response, s.tokens);
    return response;
  } catch (error) {
    return failure(error);
  }
}

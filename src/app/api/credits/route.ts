import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  session,
  sameOrigin,
  setSession,
  ServiceError,
  type Session,
} from "@/lib/supabase/server";
import { failure } from "@/features/real-estate/server-error";
import { creditAction } from "@/features/credits/domain";
function reply(s: Session, body: unknown) {
  const response = NextResponse.json(body, {
    headers: { "Cache-Control": "private, no-store" },
  });
  if (s.tokens) setSession(response, s.tokens);
  return response;
}
export async function GET(request: NextRequest) {
  try {
    const s = await session(request),
      query = request.nextUrl.searchParams,
      listing = query.get("listing");
    return reply(
      s,
      listing
        ? await s.client.rpc("listing_links", {
            listing: z.uuid().parse(listing),
          })
        : query.has("admin")
          ? await s.client.rpc("credit_admin", {})
          : await s.client.rpc("credit_overview", {}),
    );
  } catch (e) {
    return failure(e);
  }
}
export async function POST(request: NextRequest) {
  try {
    sameOrigin(request);
    const s = await session(request),
      input = creditAction.parse(await request.json());
    if (input.action === "admin")
      return reply(
        s,
        await s.client.rpc("credit_admin", { input: input.change }),
      );
    if (input.action === "spend") {
      const result = await s.client.rpc<string>("spend_credits", {
        feature_id: input.feature,
        credits: input.credits,
      });
      if (result !== "ok")
        throw new ServiceError(409, "You do not have enough credits.");
    } else if (input.action === "link-remove")
      await s.client.rpc("partner_link", { input: { remove: input.id } });
    else {
      const { listing_id, title, category, url } = input;
      await s.client.rpc("partner_link", {
        input: { listing_id, title, category, url },
      });
    }
    return reply(s, await s.client.rpc("credit_overview", {}));
  } catch (e) {
    return failure(e);
  }
}

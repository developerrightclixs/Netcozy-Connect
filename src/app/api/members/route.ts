import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  ServiceError,
  Supabase,
  sameOrigin,
  session,
  setSession,
} from "@/lib/supabase/server";
import { idSchema } from "@/features/core/validation";
import { failure } from "@/features/real-estate/server-error";
export async function GET(request: NextRequest) {
  try {
    const search = z
      .string()
      .max(254)
      .parse(request.nextUrl.searchParams.get("search") ?? "");
    const s = await session(request);
    const response = NextResponse.json(
      await s.client.rpc("members", { search }),
      { headers: { "Cache-Control": "private, no-store" } },
    );
    if (s.tokens) setSession(response, s.tokens);
    return response;
  } catch (e) {
    return failure(e);
  }
}
// Emails the member the same reset code as "Forgot password?". Administrators
// never see or choose a member's password.
export async function POST(request: NextRequest) {
  try {
    sameOrigin(request);
    const { id } = idSchema.parse(await request.json());
    const s = await session(request);
    const email = await s.client.rpc<string>("request_password_reset", {
      subject: id,
    });
    try {
      await new Supabase().request("/auth/v1/recover", "POST", { email });
    } catch (e) {
      throw e instanceof ServiceError && e.status === 429
        ? new ServiceError(
            429,
            "No email was sent: one went out very recently or the email limit was reached. Wait a minute and try again.",
          )
        : e;
    }
    const response = NextResponse.json({
      ok: true,
      message: "Password reset email sent to " + email + ".",
    });
    if (s.tokens) setSession(response, s.tokens);
    return response;
  } catch (e) {
    return failure(e);
  }
}

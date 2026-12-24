import { authFailure } from "@/features/auth/errors.mjs";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  Supabase,
  session,
  setSession,
  clearSession,
  signupDisplayName,
  sameOrigin,
  ServiceError,
  type Tokens,
} from "@/lib/supabase/server";
import { recordLogin } from "@/features/auth/record-login";
import { purposeKey } from "@/features/credits/purposes";
import { referralCode } from "@/features/credits/domain";
import {
  authSchema,
  loginSchema,
  resetSchema,
} from "@/features/core/validation";
export async function GET(request: NextRequest) {
  const headers = { "Cache-Control": "private, no-store" };
  if (!request.cookies.has("nc-access") && !request.cookies.has("nc-refresh"))
    return NextResponse.json({ account: null }, { headers });
  try {
    const s = await session(request);
    let name = signupDisplayName(s.user);
    try {
      const [profile] = await s.client.table<{ display_name: string }>(
        "profiles",
        "select=display_name&id=eq." + encodeURIComponent(s.user.id),
      );
      name = profile?.display_name.trim() || name;
    } catch {
      // Signup names are available even while the profile schema is being set up.
    }
    const response = NextResponse.json({ account: { name } }, { headers });
    if (s.tokens) setSession(response, s.tokens);
    return response;
  } catch {
    return NextResponse.json({ account: null }, { headers });
  }
}
export async function POST(request: NextRequest) {
  try {
    sameOrigin(request);
    const body = z
      .object({
        action: z.enum([
          "login",
          "signup",
          "logout",
          "verify",
          "resend",
          "forgot",
          "reset",
        ]),
        data: z.unknown().optional(),
      })
      .strict()
      .parse(await request.json());
    const client = new Supabase();
    let response: NextResponse;
    if (body.action === "logout") {
      // Provider logout revokes the refresh session; cookies are cleared even if the session expired.
      try {
        const s = await session(request);
        await s.client
          .rpc("touch_presence", { here: false })
          .catch(() => undefined);
        await s.client.request("/auth/v1/logout", "POST");
      } catch {}
      response = NextResponse.json({ ok: true });
      clearSession(response);
      return response;
    }
    if (body.action === "verify") {
      const input = z
        .object({
          email: z.string().trim().email().max(254),
          token: z.string().regex(/^[0-9]{6,10}$/),
        })
        .parse(body.data);
      const tokens = await client.request<Tokens>("/auth/v1/verify", "POST", {
        ...input,
        type: "email",
      });
      response = NextResponse.json({ ok: true });
      setSession(response, tokens);
      recordLogin(request, tokens, "EMAIL_CODE");
      return response;
    }
    if (body.action === "forgot") {
      const { email } = z
        .object({ email: z.string().trim().email().max(254) })
        .parse(body.data);
      await client.request("/auth/v1/recover", "POST", { email });
      return NextResponse.json({
        ok: true,
        // The same answer whether or not the account exists.
        message:
          "If an account uses this email, a reset code is on its way. Check your spam folder too.",
      });
    }
    if (body.action === "reset") {
      const { password, ...code } = resetSchema.parse(body.data);
      const tokens = await client.request<Tokens>("/auth/v1/verify", "POST", {
        ...code,
        type: "recovery",
      });
      const owner = new Supabase(tokens.access_token);
      try {
        await owner.request("/auth/v1/user", "PUT", { password });
      } catch (e) {
        // Choosing the current password again still proves they know it now.
        if (!(e instanceof ServiceError) || e.code !== "AUTH_SAME_PASSWORD")
          throw e instanceof ServiceError && e.status < 500
            ? new ServiceError(
                e.status,
                e.message + " Request a new code to try again.",
                e.code,
              )
            : e;
      }
      try {
        await owner.request("/auth/v1/logout?scope=others", "POST");
      } catch {
        // Supabase also ends other sessions when a password changes.
      }
      response = NextResponse.json({ ok: true });
      setSession(response, tokens);
      recordLogin(request, tokens, "PASSWORD_RESET");
      return response;
    }
    if (!["login", "signup", "resend"].includes(body.action))
      throw new ServiceError(400, "Unknown authentication action.");
    if (body.action === "resend") {
      const { email } = z
        .object({ email: z.string().trim().email() })
        .parse(body.data);
      await client.request("/auth/v1/resend", "POST", {
        type: "signup",
        email,
      });
      return NextResponse.json({
        ok: true,
        message:
          "If eligible, a new verification code has been emailed. Enter the newest code below.",
      });
    }
    const input = (body.action === "signup" ? authSchema : loginSchema).parse(
      body.data,
    );
    const settings = await client.request<{ mailer_autoconfirm?: boolean }>(
      "/auth/v1/settings",
    );
    if (settings.mailer_autoconfirm)
      throw new ServiceError(
        503,
        "Enable email confirmation in your Supabase Auth settings before using this application.",
      );
    if (body.action === "signup") {
      const { email, password } = input;
      const name = "name" in input ? input.name : undefined;
      const referral = referralCode.safeParse(
        request.cookies.get("nc-ref")?.value,
      );
      await client.request("/auth/v1/signup", "POST", {
        email,
        password,
        data: {
          ...(name ? { display_name: name } : {}),
          ...(referral.success
            ? {
                referral_code: referral.data,
                referral_purpose: purposeKey(
                  request.cookies.get("nc-for")?.value,
                ),
              }
            : {}),
        },
      });
      return NextResponse.json({
        ok: true,
        // Supabase sends nothing to an address that already has an account. Say
        // so to everyone, without revealing whether this one does.
        message:
          "Check your email and spam folder for your verification code, then enter it below. If you already have an account with this email, no code is sent: sign in or reset your password instead.",
      });
    }
    const tokens = await client.request<Tokens>(
      "/auth/v1/token?grant_type=password",
      "POST",
      input,
    );
    if (!tokens.user?.email_confirmed_at)
      throw new ServiceError(401, "Confirm your email address first.");
    response = NextResponse.json({ ok: true });
    setSession(response, tokens);
    recordLogin(request, tokens, "PASSWORD");
    return response;
  } catch (e) {
    const failure =
      e instanceof ServiceError
        ? {
            status: e.status,
            code: e.code ?? "AUTH_PROVIDER",
            error: e.message,
          }
        : authFailure(e);
    if (failure.status >= 500 || failure.status === 429)
      console.error(
        JSON.stringify({
          event: "authentication_failed",
          code: failure.code,
          errorType: e instanceof Error ? e.name : "Unknown",
        }),
      );
    const retryAfterSeconds =
      e instanceof ServiceError ? e.retryAfterSeconds : undefined;
    return NextResponse.json(
      {
        error: failure.error,
        code: failure.code,
        ...(retryAfterSeconds ? { retryAfterSeconds } : {}),
      },
      {
        status: failure.status,
        headers: {
          "Cache-Control": "no-store",
          ...(retryAfterSeconds
            ? { "Retry-After": String(retryAfterSeconds) }
            : {}),
        },
      },
    );
  }
}

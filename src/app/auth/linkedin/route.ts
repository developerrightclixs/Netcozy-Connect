import { createHash, randomBytes } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { recordLogin } from "@/features/auth/record-login";
import { applicationOrigin, supabaseConfig } from "@/lib/env.mjs";
import {
  sameOrigin,
  setSession,
  Supabase,
  type Tokens,
} from "@/lib/supabase/server";

const cookie = "nc-linkedin-pkce";
const cookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/auth/linkedin",
};

export async function POST(request: NextRequest) {
  try {
    sameOrigin(request);
  } catch {
    return new NextResponse(null, { status: 403 });
  }
  if (process.env.LINKEDIN_SIGN_IN_ENABLED !== "true")
    return new NextResponse(null, { status: 404 });
  const origin = applicationOrigin(request.nextUrl.origin);
  const verifier = randomBytes(32).toString("base64url");
  const authorize = new URL("/auth/v1/authorize", supabaseConfig().url);
  authorize.search = new URLSearchParams({
    provider: "linkedin_oidc",
    redirect_to: new URL("/auth/linkedin", origin).href,
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "s256",
  }).toString();
  const response = NextResponse.json({ url: authorize.href });
  response.cookies.set(cookie, verifier, { ...cookieOptions, maxAge: 600 });
  response.headers.set("Cache-Control", "no-store");
  return response;
}

export async function GET(request: NextRequest) {
  const origin = applicationOrigin(request.nextUrl.origin);
  const code = request.nextUrl.searchParams.get("code");
  const verifier = request.cookies.get(cookie)?.value;
  let tokens: Tokens | undefined;
  if (
    process.env.LINKEDIN_SIGN_IN_ENABLED === "true" &&
    code &&
    code.length <= 500 &&
    verifier &&
    /^[\w-]{43}$/.test(verifier)
  ) {
    try {
      const exchanged = await new Supabase().request<Tokens>(
        "/auth/v1/token?grant_type=pkce",
        "POST",
        { auth_code: code, code_verifier: verifier },
      );
      if (exchanged.user?.email && exchanged.user.email_confirmed_at)
        tokens = exchanged;
    } catch {
      // An expired, cancelled or mismatched flow can be restarted from login.
    }
  }
  const response = NextResponse.redirect(
    new URL(tokens ? "/dashboard" : "/login?error=linkedin", origin),
    303,
  );
  response.cookies.set(cookie, "", { ...cookieOptions, maxAge: 0 });
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  if (tokens) {
    setSession(response, tokens);
    recordLogin(request, tokens, "LINKEDIN");
  }
  return response;
}

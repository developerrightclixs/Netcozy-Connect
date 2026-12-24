import "server-only";
import { after, type NextRequest } from "next/server";
import { Supabase, type Tokens } from "@/lib/supabase/server";
export type LoginMethod =
  "PASSWORD" | "EMAIL_CODE" | "PASSWORD_RESET" | "LINKEDIN";
// Runs after the response: history must never slow down or block a sign-in.
export function recordLogin(
  request: NextRequest,
  tokens: Tokens,
  sign_in_method: LoginMethod,
) {
  const user_agent = (request.headers.get("user-agent") ?? "").slice(0, 300);
  after(async () => {
    try {
      await new Supabase(tokens.access_token).rpc("record_login", {
        sign_in_method,
        user_agent,
      });
    } catch {
      console.error(JSON.stringify({ event: "login_not_recorded" }));
    }
  });
}

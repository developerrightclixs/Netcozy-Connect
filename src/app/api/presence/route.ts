import { NextRequest, NextResponse } from "next/server";
import { Supabase, sameOrigin } from "@/lib/supabase/server";
import { failure } from "@/features/real-estate/server-error";
// Never refreshes the session: refresh tokens work once, so a background call
// could otherwise sign out the page that is loading next to it.
export async function POST(request: NextRequest) {
  try {
    sameOrigin(request);
    const access = request.cookies.get("nc-access")?.value;
    if (access)
      await new Supabase(access)
        .rpc("touch_presence", { here: true })
        .catch(() => undefined);
    return new NextResponse(null, { status: 204 });
  } catch (e) {
    return failure(e);
  }
}

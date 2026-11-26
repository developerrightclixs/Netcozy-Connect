import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { session, setSession } from "@/lib/supabase/server";
import { failure } from "@/features/real-estate/server-error";

const registryResponse = z.object({
  studies: z.array(
    z.object({
      protocolSection: z.object({
        identificationModule: z.object({
          nctId: z.string().regex(/^NCT\d{8}$/),
          briefTitle: z.string(),
        }),
        statusModule: z.object({ overallStatus: z.string() }),
      }),
    }),
  ),
});

export async function GET(request: NextRequest) {
  try {
    const userSession = await session(request);
    const term = request.nextUrl.searchParams.get("q")?.trim() ?? "";
    const headers = { "Cache-Control": "private, no-store" };
    if (term.length < 2 || term.length > 100) {
      return NextResponse.json(
        { error: "Enter a search term between 2 and 100 characters." },
        { status: 400, headers },
      );
    }

    let response: NextResponse;
    try {
      const url = new URL("https://clinicaltrials.gov/api/v2/studies");
      url.searchParams.set("query.term", term);
      url.searchParams.set("pageSize", "12");
      url.searchParams.set("fields", "NCTId,BriefTitle,OverallStatus");
      const upstream = await fetch(url, {
        cache: "no-store",
        signal: AbortSignal.timeout(8000),
      });
      if (!upstream.ok) throw new Error("Registry request failed");
      const { studies } = registryResponse.parse(await upstream.json());
      response = NextResponse.json(
        {
          studies: studies.map(({ protocolSection }) => ({
            id: protocolSection.identificationModule.nctId,
            title: protocolSection.identificationModule.briefTitle,
            status: protocolSection.statusModule.overallStatus,
          })),
        },
        { headers },
      );
    } catch {
      response = NextResponse.json(
        { error: "ClinicalTrials.gov is unavailable. Try again shortly." },
        { status: 503, headers },
      );
    }
    if (userSession.tokens) setSession(response, userSession.tokens);
    return response;
  } catch (error) {
    return failure(error);
  }
}

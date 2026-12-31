import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  sameOrigin,
  ServiceError,
  session,
  setSession,
  type Session,
} from "@/lib/supabase/server";
import { supabaseConfig } from "@/lib/env.mjs";
import { failure } from "@/features/real-estate/server-error";
import {
  applicantActionSchema,
  applicantQuerySchema,
  jobFileBucket,
  type Applicant,
  type ApplicantList,
} from "@/features/jobs/domain";
function done(s: Session, response: NextResponse) {
  response.headers.set("Cache-Control", "private, no-store");
  if (s.tokens) setSession(response, s.tokens);
  return response;
}
// The list of applicants, or with ?file= a short-lived download of one file.
// Row-level security limits both to the job's recruiter and administrators.
export async function GET(request: NextRequest) {
  try {
    const query = Object.fromEntries(
        [...request.nextUrl.searchParams].filter(([, v]) => v),
      ),
      s = await session(request);
    if (!query.file)
      return done(
        s,
        NextResponse.json(
          await s.client.rpc<ApplicantList>("job_applicants", {
            input: applicantQuerySchema.parse(query),
          }),
        ),
      );
    const kind = z.enum(["cv", "document"]).parse(query.file),
      id = z.uuid().parse(query.id);
    const applicant = (
      await s.client.table<Applicant>("job_applications", "id=eq." + id)
    )[0];
    if (!applicant) throw new ServiceError(404, "Application not found.");
    const signed = await s.client.request<{ signedURL: string }>(
      `/storage/v1/object/sign/${jobFileBucket}/${id}/${kind}`,
      "POST",
      { expiresIn: 60 },
    );
    if (!signed.signedURL?.startsWith("/object/sign/" + jobFileBucket + "/"))
      throw new ServiceError(503, "Unexpected storage response.");
    const response = NextResponse.redirect(
      supabaseConfig().url +
        "/storage/v1" +
        signed.signedURL +
        "&download=" +
        encodeURIComponent(
          kind === "cv" ? applicant.cv_name : applicant.document_name,
        ),
      303,
    );
    response.headers.set("Referrer-Policy", "no-referrer");
    return done(s, response);
  } catch (e) {
    return failure(e);
  }
}
export async function POST(request: NextRequest) {
  try {
    sameOrigin(request);
    const s = await session(request),
      input = applicantActionSchema.parse(await request.json());
    if (input.action === "delete")
      await s.client.request("/storage/v1/object/" + jobFileBucket, "DELETE", {
        prefixes: [input.id + "/cv", input.id + "/document"],
      });
    await s.client.rpc("job_applicant_action", { input });
    return done(s, NextResponse.json({ ok: true }));
  } catch (e) {
    return failure(e);
  }
}

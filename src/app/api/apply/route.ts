import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { sameOrigin, ServiceError } from "@/lib/supabase/server";
import { serviceClient, visitorHash } from "@/lib/supabase/service";
import { failure } from "@/features/real-estate/server-error";
import { publicJobs } from "@/features/jobs/public-jobs";
import {
  applicantSchema,
  jobFileBucket,
  MAX_APPLY_BYTES,
  readAnswers,
  readJobFile,
} from "@/features/jobs/domain";
export const maxDuration = 60;
const problems: Record<string, [number, string]> = {
  closed: [404, "This job is no longer open for applications."],
  changed: [
    409,
    "This job was changed while you were applying. Reload the page and apply again.",
  ],
  limit: [429, "Too many applications for now. Please try again later."],
};
const large = "Each file must be at most 2 MB.";
// Public: anyone can apply to an open job, without an account.
export async function POST(request: NextRequest) {
  try {
    sameOrigin(request);
    if (Number(request.headers.get("content-length")) > MAX_APPLY_BYTES)
      throw new ServiceError(413, large);
    const form = await request.formData();
    const value = (name: string) => {
      const v = form.get(name);
      return typeof v === "string" ? v : "";
    };
    // People never see this field; automated form fillers complete it.
    if (value("company_website"))
      throw new ServiceError(400, "The application could not be sent.");
    const listing_id = z.uuid().parse(value("listing_id")),
      revision = z.coerce.number().int().min(1).parse(value("revision"));
    const applicant = applicantSchema.parse(
      Object.fromEntries(
        Object.keys(applicantSchema.shape).map((k) => [k, value(k)]),
      ),
    );
    if (value("consent") !== "on")
      throw new ServiceError(
        400,
        "Agree to share your details before you apply.",
      );
    const file = async (name: string, label: string) => {
      const f = form.get(name);
      if (!(f instanceof File) || !f.size)
        throw new ServiceError(400, "Add your " + label + ".");
      const bytes = new Uint8Array(await f.arrayBuffer()),
        read = readJobFile(bytes, f.name);
      if (!read)
        throw new ServiceError(
          400,
          `Your ${label} must be a PDF, Word (.docx), PNG or JPEG file of at most 2 MB.`,
        );
      return { ...read, bytes };
    };
    const cv = await file("cv", "CV"),
      extra = await file("document", "additional document");
    const job = (await publicJobs(listing_id))[0];
    const client = serviceClient(),
      id = randomUUID();
    const step = async (input: Record<string, unknown>) => {
      const result = await client.rpc<string>("job_apply", {
        input: { ...input, id, listing_id, revision },
      });
      if (result !== "ok")
        throw new ServiceError(...(problems[result] ?? problems.closed));
    };
    if (!job) throw new ServiceError(...problems.closed);
    if (job.revision !== revision) throw new ServiceError(...problems.changed);
    const answers = readAnswers(job.fields, (field) =>
      value("custom-" + field),
    );
    await step({
      action: "check",
      visitor: visitorHash(
        request.headers.get("x-real-ip") ??
          request.headers.get("x-forwarded-for")?.split(",")[0].trim() ??
          "unknown",
      ),
    });
    try {
      await Promise.all([
        client.uploadPrivate(jobFileBucket, id + "/cv", cv.bytes, cv.mime),
        client.uploadPrivate(
          jobFileBucket,
          id + "/document",
          extra.bytes,
          extra.mime,
        ),
      ]);
      await step({
        action: "submit",
        ...applicant,
        answers,
        consent: true,
        cv_name: cv.name,
        document_name: extra.name,
      });
    } catch (e) {
      await client
        .request("/storage/v1/object/" + jobFileBucket, "DELETE", {
          prefixes: [id + "/cv", id + "/document"],
        })
        .catch(() =>
          console.error(JSON.stringify({ event: "job_files_left", id })),
        );
      if (e instanceof ServiceError && [404, 409].includes(e.status)) throw e;
      throw new ServiceError(
        503,
        "Your application could not be saved. Please try again.",
      );
    }
    return NextResponse.json({ ok: true });
  } catch (e) {
    return failure(e);
  }
}

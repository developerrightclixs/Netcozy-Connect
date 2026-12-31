import type { Metadata } from "next";
import Link from "next/link";
import { z } from "zod";
import { publicJobs } from "@/features/jobs/public-jobs";
import { JobApplyForm } from "@/components/job-apply-form";
import { JobFacts, JobLayout, JobsUnavailable } from "@/components/job-page";
export const metadata: Metadata = {
  title: "Apply for a job · Netcozy Connect",
};
export default async function JobPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const id = z.uuid().safeParse((await params).id);
  const jobs = id.success ? await publicJobs(id.data).catch(() => null) : [],
    job = jobs?.[0];
  return (
    <JobLayout>
      <Link href="/jobs">← All open jobs</Link>
      {!jobs ? (
        <JobsUnavailable />
      ) : !job ? (
        <div className="empty">
          <h1>This job is not open</h1>
          <p>It may be filled, closed or being updated.</p>
        </div>
      ) : (
        <>
          <h1>{job.title}</h1>
          <JobFacts job={job} />
          <section className="panel">
            <h2>About this job</h2>
            <p className="job-text">{job.summary}</p>
            <dl className="property-payload">
              <div>
                <dt>Skills</dt>
                <dd>{job.facts.skills.join(", ")}</dd>
              </div>
              <div>
                <dt>Terms</dt>
                <dd>{job.facts.engagement}</dd>
              </div>
            </dl>
          </section>
          <section className="panel">
            <h2>Apply for this job</h2>
            <p className="fine">
              All fields are mandatory unless marked optional.
            </p>
            <JobApplyForm job={job} />
          </section>
        </>
      )}
    </JobLayout>
  );
}

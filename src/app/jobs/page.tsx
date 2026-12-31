import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { publicJobs } from "@/features/jobs/public-jobs";
import { JobFacts, JobLayout, JobsUnavailable } from "@/components/job-page";
export const metadata: Metadata = { title: "Open jobs · Netcozy Connect" };
export default async function JobsPage() {
  await connection();
  const jobs = await publicJobs().catch(() => null);
  return (
    <JobLayout>
      <h1>Open jobs</h1>
      <p className="muted">Apply online. You do not need an account.</p>
      {!jobs && <JobsUnavailable />}
      {jobs && !jobs.length && (
        <div className="empty">
          <h3>No open jobs right now</h3>
          <p>Please come back soon.</p>
        </div>
      )}
      {jobs?.map((job) => (
        <article className="panel" key={job.id}>
          <h2>
            <Link href={"/jobs/" + job.id}>{job.title}</Link>
          </h2>
          <JobFacts job={job} />
          <p>
            {job.summary.length > 240
              ? job.summary.slice(0, 240).trimEnd() + "…"
              : job.summary}
          </p>
          <Link className="button secondary" href={"/jobs/" + job.id}>
            View and apply
          </Link>
        </article>
      ))}
    </JobLayout>
  );
}

import type { Metadata } from "next";
import { connection } from "next/server";
import { publicJobs } from "@/features/jobs/public-jobs";
import { JobCard, JobLayout, JobsUnavailable } from "@/components/job-page";
export const metadata: Metadata = { title: "Open jobs · Netcozy Connect" };
export default async function JobsPage() {
  await connection();
  const jobs = await publicJobs().catch(() => null);
  return (
    <JobLayout>
      <section className="jobs-hero">
        <div>
          <h1>Open jobs</h1>
          <p>Apply online. You do not need an account.</p>
        </div>
        {!!jobs?.length && (
          <p className="jobs-count">
            {jobs.length} open {jobs.length === 1 ? "job" : "jobs"}
          </p>
        )}
      </section>
      {!jobs && <JobsUnavailable />}
      {jobs && !jobs.length && (
        <div className="empty">
          <h3>No open jobs right now</h3>
          <p>Please come back soon.</p>
        </div>
      )}
      {jobs?.map((job) => (
        <JobCard job={job} key={job.id} />
      ))}
    </JobLayout>
  );
}

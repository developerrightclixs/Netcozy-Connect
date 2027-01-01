import Link from "next/link";
import { formatPrice } from "@/features/modules/domain";
import { jobKinds, type PublicJob } from "@/features/jobs/domain";
import { Brand } from "./brand";
import { LandingAccount } from "./landing-account";
export function JobLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <header className="landing-nav">
        <Brand href="/" />
        <LandingAccount />
      </header>
      <main className="jobs-main">{children}</main>
      <footer className="landing-footer">
        Jobs are posted by members and are not verified by Netcozy. Never pay
        anyone to apply. <Link href="/jobs">All open jobs</Link>
      </footer>
    </>
  );
}
export function JobFacts({ job }: { job: PublicJob }) {
  return (
    <p className="muted">
      {jobKinds[job.facts.kind] ?? job.facts.kind} · {job.region}
      {job.facts.remote ? " · Remote possible" : ""}
      {Number(job.price_minor) > 0
        ? " · " + formatPrice(job.price_minor, job.currency)
        : ""}
    </p>
  );
}
export function JobCard({ job }: { job: PublicJob }) {
  const skills = job.facts.skills;
  return (
    <article className="panel job-card">
      <div className="job-card-main">
        <div className="job-tags">
          <span className="badge">
            {jobKinds[job.facts.kind] ?? job.facts.kind}
          </span>
          {job.facts.remote && <span className="badge">Remote possible</span>}
        </div>
        <h2>
          <Link href={"/jobs/" + job.id}>{job.title}</Link>
        </h2>
        <p className="job-place">
          {job.region} · Updated{" "}
          {new Date(job.updated_at).toLocaleDateString("en", {
            dateStyle: "medium",
            timeZone: "UTC",
          })}
        </p>
        <p>
          {job.summary.length > 240
            ? job.summary.slice(0, 240).trimEnd() + "…"
            : job.summary}
        </p>
        {skills.length > 0 && (
          <ul className="job-skills" aria-label="Skills">
            {skills.slice(0, 6).map((skill) => (
              <li key={skill}>{skill}</li>
            ))}
            {skills.length > 6 && <li>+{skills.length - 6} more</li>}
          </ul>
        )}
      </div>
      <div className="job-card-side">
        <div>
          {Number(job.price_minor) > 0 && (
            <strong>{formatPrice(job.price_minor, job.currency)}</strong>
          )}
          <p className="fine">{job.facts.engagement}</p>
        </div>
        <Link className="button" href={"/jobs/" + job.id}>
          View and apply
        </Link>
      </div>
    </article>
  );
}
export function JobsUnavailable() {
  return (
    <div className="notice error" role="alert">
      Jobs could not be loaded. Please try again later.
    </div>
  );
}

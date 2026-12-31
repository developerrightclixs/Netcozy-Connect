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
export function JobsUnavailable() {
  return (
    <div className="notice error" role="alert">
      Jobs could not be loaded. Please try again later.
    </div>
  );
}

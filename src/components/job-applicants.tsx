"use client";
import { useCallback, useEffect, useState } from "react";
import {
  applicantStatuses,
  type Applicant,
  type ApplicantList,
  type ApplicantStatus,
} from "@/features/jobs/domain";
import { WorkspaceLoader } from "./workspace-loader";
import { field } from "./ui";
const statuses = Object.entries(applicantStatuses) as [
  ApplicantStatus,
  string,
][];
const when = (value: string) => new Date(value).toLocaleString();
const fileLink = (a: Applicant, file: string) =>
  "/api/job-applications?" + new URLSearchParams({ file, id: a.id });
export function JobApplicants() {
  const [job, setJob] = useState(""),
    [status, setStatus] = useState(""),
    [search, setSearch] = useState(""),
    [page, setPage] = useState(0);
  const [data, setData] = useState<ApplicantList | null>(null),
    [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  const load = useCallback(
    async (signal?: AbortSignal) => {
      const r = await fetch(
        "/api/job-applications?" +
          new URLSearchParams({
            listing_id: job,
            status,
            search,
            page: String(page),
          }),
        { cache: "no-store", signal },
      );
      const body = await r.json();
      if (!r.ok) throw new Error(body.error ?? "Unable to load applicants.");
      return body as ApplicantList;
    },
    [job, status, search, page],
  );
  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal)
      .then((d) => {
        setData(d);
        setError("");
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      });
    return () => controller.abort();
  }, [load]);
  async function act(input: Record<string, string>, success: string) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const r = await fetch("/api/job-applications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      const body = await r.json();
      if (!r.ok) throw new Error(body.error ?? "Unable to save.");
      const next = await load();
      // The last applicant of a page was moved or deleted.
      if (!next.rows.length && page) setPage(page - 1);
      else setData(next);
      setMessage(success);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const everyone = Object.values(data?.counts ?? {}).reduce((a, b) => a + b, 0);
  return (
    <section className="panel">
      <h2>Job applicants</h2>
      <p>
        Applications from your public job pages. Applicant details and files are
        not verified or scanned for viruses, so open files with care.
      </p>
      {error && (
        <div className="notice error" role="alert">
          {error}
        </div>
      )}
      {message && (
        <div className="notice success" role="status">
          {message}
        </div>
      )}
      {!data ? (
        !error && <WorkspaceLoader />
      ) : (
        <fieldset disabled={busy} className="workspace-fields" aria-busy={busy}>
          <form
            className="filter-bar"
            onSubmit={(e) => {
              e.preventDefault();
              setSearch(field(new FormData(e.currentTarget), "search"));
              setPage(0);
            }}
          >
            <label>
              Job
              <select
                aria-label="Job"
                value={job}
                onChange={(e) => {
                  setJob(e.target.value);
                  setPage(0);
                }}
              >
                <option value="">All jobs</option>
                {data.jobs.map((j) => (
                  <option key={j.id} value={j.id}>
                    {j.title} ({j.total})
                  </option>
                ))}
              </select>
            </label>
            <label>
              Name or email
              <input name="search" maxLength={100} defaultValue={search} />
            </label>
            <button className="button secondary">Search</button>
          </form>
          <div className="row applicant-stages" aria-label="Stage">
            {[["", "All"] as const, ...statuses].map(([key, label]) => (
              <button
                type="button"
                key={key}
                aria-pressed={status === key}
                className={"button " + (status === key ? "" : "secondary")}
                onClick={() => {
                  setStatus(key);
                  setPage(0);
                }}
              >
                {label} (
                {key ? (data.counts[key as ApplicantStatus] ?? 0) : everyone})
              </button>
            ))}
          </div>
          {!data.rows.length && (
            <div className="empty">
              <h3>No applicants here yet</h3>
              <p>
                {data.jobs.length
                  ? "Try another job, stage or search."
                  : "Create a job under Your listings. After approval, share its public page to receive applications."}
              </p>
            </div>
          )}
          {data.rows.map((a) => (
            <ApplicantCard
              key={a.id + a.events.length}
              applicant={a}
              act={act}
            />
          ))}
          {data.total > 20 && (
            <div className="row">
              <button
                type="button"
                className="button secondary"
                disabled={!page}
                onClick={() => setPage(page - 1)}
              >
                Previous
              </button>
              <span>
                Page {page + 1} of {Math.ceil(data.total / 20)}
              </span>
              <button
                type="button"
                className="button secondary"
                disabled={(page + 1) * 20 >= data.total}
                onClick={() => setPage(page + 1)}
              >
                Next
              </button>
            </div>
          )}
        </fieldset>
      )}
    </section>
  );
}
function ApplicantCard({
  applicant: a,
  act,
}: {
  applicant: Applicant;
  act: (input: Record<string, string>, success: string) => Promise<void>;
}) {
  const [deleting, setDeleting] = useState(false);
  return (
    <article className="claim-row" aria-label={"Applicant " + a.full_name}>
      <h3>
        {a.full_name}{" "}
        <span className="badge">{applicantStatuses[a.status]}</span>
      </h3>
      <p className="fine">
        {a.job_title} · Applied {when(a.created_at)}
        {a.earlier > 0 &&
          ` · Applied ${a.earlier} ${a.earlier === 1 ? "time" : "times"} before with this email`}
      </p>
      <dl className="property-payload">
        <div>
          <dt>Email</dt>
          <dd>
            <a href={"mailto:" + a.email}>{a.email}</a>
          </dd>
        </div>
        <div>
          <dt>Telephone</dt>
          <dd>
            <a href={"tel:" + a.phone.replace(/[^+\d]/g, "")}>{a.phone}</a>
          </dd>
        </div>
        {[
          ["LinkedIn profile", a.linkedin_url],
          ["Social profile", a.social_url],
        ].map(([label, url]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>
              <ExternalLink url={url} />
            </dd>
          </div>
        ))}
        <div>
          <dt>CV</dt>
          <dd>
            <a href={fileLink(a, "cv")}>{a.cv_name}</a>
          </dd>
        </div>
        <div>
          <dt>Additional document</dt>
          <dd>
            <a href={fileLink(a, "document")}>{a.document_name}</a>
          </dd>
        </div>
        {a.answers.map((answer, i) => (
          <div key={i}>
            <dt>{answer.label}</dt>
            <dd className="applicant-answer">
              {answer.type === "LINK" ? (
                <ExternalLink url={answer.value} />
              ) : (
                answer.value
              )}
            </dd>
          </div>
        ))}
      </dl>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          void act(
            {
              action: "update",
              id: a.id,
              status: field(f, "status"),
              note: field(f, "note"),
            },
            a.full_name + " was updated.",
          );
        }}
      >
        <div className="form-grid">
          <label>
            Stage
            <select name="status" aria-label="Stage" defaultValue={a.status}>
              {statuses.map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Private note (optional)
            <input name="note" maxLength={2000} />
          </label>
        </div>
        <div className="row">
          <button className="button">Save</button>
          {deleting ? (
            <>
              <span>Delete this application and its files for good?</span>
              <button
                type="button"
                className="button danger"
                onClick={() =>
                  void act(
                    { action: "delete", id: a.id },
                    "The application and its files were deleted.",
                  )
                }
              >
                Delete for good
              </button>
              <button
                type="button"
                className="text-button"
                onClick={() => setDeleting(false)}
              >
                Keep it
              </button>
            </>
          ) : (
            <button
              type="button"
              className="text-button"
              onClick={() => setDeleting(true)}
            >
              Delete application
            </button>
          )}
        </div>
      </form>
      {a.events.length > 0 && (
        <details>
          <summary>History and notes ({a.events.length})</summary>
          {a.events.map((e) => (
            <p key={e.id} className="fine">
              {when(e.created_at)}
              {e.status && " · Moved to " + applicantStatuses[e.status]}
              {e.note && " · " + e.note}
            </p>
          ))}
        </details>
      )}
    </article>
  );
}
function ExternalLink({ url }: { url: string }) {
  return (
    <a href={url} target="_blank" rel="noopener noreferrer nofollow">
      {url}
    </a>
  );
}

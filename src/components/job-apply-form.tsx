"use client";
import { useState } from "react";
import {
  jobFileAccept,
  MAX_JOB_FILE_BYTES,
  type JobField,
  type PublicJob,
} from "@/features/jobs/domain";
function CustomField({ field: f }: { field: JobField }) {
  const name = "custom-" + f.id;
  const label = f.label + (f.required ? "" : " (optional)");
  const common = { name, required: f.required, "aria-label": label };
  return (
    <label>
      {label}
      {f.type === "LONG_TEXT" ? (
        <textarea {...common} maxLength={2000} />
      ) : f.type === "CHOICE" || f.type === "YES_NO" ? (
        <select {...common} defaultValue="">
          <option value="">Choose…</option>
          {(f.type === "YES_NO" ? ["Yes", "No"] : f.options).map((o) => (
            <option key={o}>{o}</option>
          ))}
        </select>
      ) : (
        <input
          {...common}
          maxLength={300}
          type={
            f.type === "NUMBER" ? "number" : f.type === "DATE" ? "date" : "text"
          }
          step={f.type === "NUMBER" ? "any" : undefined}
          inputMode={f.type === "LINK" ? "url" : undefined}
          placeholder={f.type === "LINK" ? "https://" : undefined}
        />
      )}
    </label>
  );
}
function FileField({ name, label }: { name: string; label: string }) {
  return (
    <label>
      {label}
      <input
        type="file"
        name={name}
        required
        accept={jobFileAccept}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.setCustomValidity(
            file && file.size > MAX_JOB_FILE_BYTES
              ? "This file is larger than 2 MB. Choose a smaller one."
              : "",
          );
          e.target.reportValidity();
        }}
      />
      <span className="fine">PDF, Word (.docx), PNG or JPEG, up to 2 MB</span>
    </label>
  );
}
export function JobApplyForm({ job }: { job: PublicJob }) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [sent, setSent] = useState(false);
  if (sent)
    return (
      <div className="notice success" role="status">
        <strong>Your application was sent.</strong> The recruiter will contact
        you by email or telephone if they want to take it further.
      </div>
    );
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy) return;
        const body = new FormData(e.currentTarget);
        setBusy(true);
        setError("");
        try {
          const r = await fetch("/api/apply", { method: "POST", body });
          const result = await r.json().catch(() => null);
          if (!r.ok)
            throw new Error(
              result?.error ??
                (r.status === 413
                  ? "Your files are too large. Each file must be at most 2 MB."
                  : "Your application could not be sent. Please try again."),
            );
          setSent(true);
        } catch (e) {
          setError(
            e instanceof TypeError
              ? "Unable to connect. Please try again."
              : (e as Error).message,
          );
        } finally {
          setBusy(false);
        }
      }}
    >
      <input type="hidden" name="listing_id" value={job.id} />
      <input type="hidden" name="revision" value={job.revision} />
      <div className="job-trap" aria-hidden="true">
        <input name="company_website" tabIndex={-1} autoComplete="off" />
      </div>
      <div className="form-grid">
        <label>
          Full name
          <input
            name="full_name"
            autoComplete="name"
            required
            minLength={2}
            maxLength={100}
          />
        </label>
        <label>
          Email
          <input
            name="email"
            type="email"
            autoComplete="email"
            required
            maxLength={254}
          />
        </label>
        <label>
          Telephone
          <input
            name="phone"
            type="tel"
            autoComplete="tel"
            required
            minLength={7}
            maxLength={30}
          />
        </label>
        <label>
          LinkedIn profile
          <input
            name="linkedin_url"
            inputMode="url"
            required
            maxLength={300}
            placeholder="https://www.linkedin.com/in/your-name"
          />
        </label>
        <label>
          Social profile
          <input
            name="social_url"
            inputMode="url"
            required
            maxLength={300}
            placeholder="https://"
          />
        </label>
      </div>
      <div className="form-grid">
        <FileField name="cv" label="CV" />
        <FileField name="document" label="Additional document" />
      </div>
      {job.fields.map((f) => (
        <CustomField key={f.id} field={f} />
      ))}
      <label className="checkbox">
        <input type="checkbox" name="consent" required />I agree that my details
        and files are stored by Netcozy Connect and shared with this recruiter
        to process my application
      </label>
      {error && (
        <div className="notice error" role="alert">
          {error}
        </div>
      )}
      <button className="button" disabled={busy}>
        {busy ? "Sending…" : "Send application"}
      </button>
    </form>
  );
}

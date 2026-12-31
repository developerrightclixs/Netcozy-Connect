import Link from "next/link";
import { useState } from "react";
import { BulkInvite } from "./bulk-invite";
export type Prospect = {
  source: string;
  id: string;
  name: string;
  industry: string;
  kind: string;
  email: string | null;
  link: string | null;
  status: string;
  added_by: string | null;
};
export function Prospects({ manager }: { manager: boolean }) {
  const [rows, setRows] = useState<Prospect[] | null>(null),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false),
    [query, setQuery] = useState(""),
    [airtable, setAirtable] = useState(false),
    [mail, setMail] = useState(false),
    [page, setPage] = useState(0);
  async function post(body: unknown) {
    const response = await fetch("/api/prospects", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await response.json();
    if (response.ok) {
      setRows(data.rows);
      setMail(data.mailReady);
      setAirtable(data.airtableReady);
    }
    return { ...data, status: response.status };
  }
  async function load(action: string, id?: string, contact?: unknown) {
    setBusy(true);
    try {
      const data = await post({ action, id, contact });
      setMessage(data.message);
      if (data.status === 200) {
        if (action === "add") {
          setQuery("");
        }
        setPage(0);
      }
    } catch {
      setMessage("Connection interrupted. Refresh to check the latest status.");
    } finally {
      setBusy(false);
    }
  }
  const filtered = (rows ?? []).filter((row) =>
    [row.name, row.email, row.industry, row.kind, row.status, row.added_by]
      .join(" ")
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  const contacts = rows?.filter((row) => row.email).length ?? 0;
  return (
    <section className="panel">
      <div className="section-heading">
        <h2>People onboarding</h2>
        <button
          className="button secondary"
          disabled={busy}
          onClick={() => load("list")}
        >
          {rows ? "Refresh" : "View prospects"}
        </button>
      </div>
      <p>
        {!manager
          ? "Add contacts who requested an invitation and invite them. You see only the contacts you added. Saving sends no email."
          : "Discover employers through Arbeitnow or add contacts who requested an invitation. Saving and syncing send no email."}
      </p>
      {manager && (
        <button className="button" disabled={busy} onClick={() => load("sync")}>
          Sync sources
        </button>
      )}
      <p className="fine">
        Each person has a daily invitation allowance. Reached yours?{" "}
        <Link href="/credits">Use credits to send more</Link>.
      </p>
      <p role="status">{busy ? "Working…" : message}</p>
      {rows && (
        <>
          <p>
            <strong>{contacts} contacts</strong> · {rows.length - contacts}{" "}
            discovered employers ·{" "}
            {rows.filter((r) => r.status === "onboarded").length} onboarded
          </p>
          {!mail && (
            <p className="notice">
              Configure the Netcozy mailbox and site address to enable email
              invitations.
            </p>
          )}
          <details>
            <summary>Add contact</summary>
            <form
              key={contacts}
              onSubmit={(e) => {
                e.preventDefault();
                const data = new FormData(e.currentTarget);
                void load("add", undefined, {
                  ...Object.fromEntries(data),
                  approved: data.has("approved"),
                });
              }}
            >
              <fieldset className="prospect-fields" disabled={busy}>
                <div className="prospect-inputs">
                  <label>
                    Name
                    <input required name="name" maxLength={200} />
                  </label>
                  <label>
                    Email
                    <input required name="email" type="email" />
                  </label>
                  <label>
                    Industry
                    <input required name="industry" maxLength={200} />
                  </label>
                  <label>
                    Role
                    <select name="kind">
                      <option>Employer</option>
                      <option>Recruiter</option>
                      <option>Job seeker</option>
                    </select>
                  </label>
                </div>
                <label className="check">
                  <input type="checkbox" required name="approved" /> This person
                  requested a Netcozy Connect invitation.
                </label>
                <button type="submit" className="button">
                  Save contact
                </button>
              </fieldset>
            </form>
          </details>
          <BulkInvite mail={mail} busy={busy} setBusy={setBusy} post={post} />
          <label>
            Search prospects
            <input
              type="search"
              placeholder={
                manager
                  ? "Name, industry, role, status or sales rep"
                  : "Name, industry, role or status"
              }
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(0);
              }}
            />
          </label>
          {filtered.slice(page * 10, page * 10 + 10).map((r) => (
            <article key={r.id} className="lead-card">
              <h3>{r.name}</h3>
              <p>
                {r.kind} · {r.industry} · <strong>{r.status}</strong>
                {manager && <> · Added by {r.added_by ?? "company"}</>}
              </p>
              {r.link ? (
                <a href={r.link} target="_blank" rel="noopener noreferrer">
                  View opening on Arbeitnow ↗
                </a>
              ) : (
                <p>{r.email}</p>
              )}
              {r.status === "ready" && (
                <button
                  className="button secondary"
                  disabled={
                    busy || !mail || (r.source === "Airtable" && !airtable)
                  }
                  onClick={() => {
                    if (
                      window.confirm(
                        "Send one Netcozy Connect signup invitation to " +
                          r.email +
                          "?" +
                          (r.source === "Manual"
                            ? " Confirm their request is still valid."
                            : ""),
                      )
                    )
                      void load("invite", r.id);
                  }}
                >
                  {r.source === "Airtable" && !airtable
                    ? "Reconnect Airtable to verify permission"
                    : "Send invitation"}
                </button>
              )}
            </article>
          ))}
          {!filtered.length ? (
            <p>No matching prospects.</p>
          ) : (
            <div className="section-heading">
              <button
                className="button secondary"
                disabled={!page}
                onClick={() => setPage(page - 1)}
              >
                Previous
              </button>
              {page + 1} / {Math.ceil(filtered.length / 10)}
              <button
                className="button secondary"
                disabled={(page + 1) * 10 >= filtered.length}
                onClick={() => setPage(page + 1)}
              >
                Next
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}

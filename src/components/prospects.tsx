import { useState } from "react";
type Prospect = {
  id: string;
  name: string;
  industry: string;
  kind: string;
  email: string | null;
  link: string | null;
  status: string;
};
export function Prospects() {
  const [rows, setRows] = useState<Prospect[] | null>(null),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false),
    [query, setQuery] = useState(""),
    [mail, setMail] = useState(false),
    [page, setPage] = useState(0);
  async function load(action: string, id?: string) {
    setBusy(true);
    try {
      const response = await fetch("/api/prospects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, id }),
      });
      const data = await response.json();
      setMessage(data.message);
      if (response.ok) {
        setRows(data.rows);
        setMail(data.mailReady);
        setPage(0);
      }
    } catch {
      setMessage("Connection interrupted. Refresh to check the latest status.");
    } finally {
      setBusy(false);
    }
  }
  const filtered = (rows ?? []).filter((row) =>
    [row.name, row.email, row.industry, row.kind, row.status]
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
        Discover hiring employers through Arbeitnow and import invitation
        requests from Airtable. Syncing sends no email.
      </p>
      <button className="button" disabled={busy} onClick={() => load("sync")}>
        Sync sources
      </button>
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
              Configure Airtable, Gmail and the site address to enable email
              invitations.
            </p>
          )}
          <label>
            Search prospects
            <input
              type="search"
              placeholder="Name, industry, role or status"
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
                  disabled={busy || !mail}
                  onClick={() => {
                    if (
                      window.confirm(
                        "Send one Netcozy Connect signup invitation to " +
                          r.email +
                          "?",
                      )
                    )
                      void load("invite", r.id);
                  }}
                >
                  Send invitation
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

"use client";
import { useEffect, useState } from "react";
type Member = {
  id: string;
  name: string | null;
  email: string;
  online: boolean;
  last_seen_at: string | null;
};
type Members = {
  online: number;
  total: number;
  found: number;
  members: Member[];
};
export function MembersOnline() {
  const [data, setData] = useState<Members | null>(null),
    [search, setSearch] = useState(""),
    [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [failed, setFailed] = useState(""),
    [confirming, setConfirming] = useState(""),
    [sending, setSending] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    const load = () => {
      if (document.visibilityState !== "visible") return;
      fetch("/api/members?search=" + encodeURIComponent(search.trim()), {
        cache: "no-store",
        signal: controller.signal,
      })
        .then(async (r) => {
          const body = await r.json();
          if (!r.ok) throw new Error(body.error);
          setData(body);
          setError("");
        })
        .catch((e) => {
          if (!controller.signal.aborted) setError(e.message);
        });
    };
    // The short wait avoids one request per letter typed.
    const first = setTimeout(load, 250),
      timer = setInterval(load, 30_000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
      controller.abort();
    };
  }, [search]);
  async function sendReset(id: string) {
    if (sending) return;
    setSending(true);
    setMessage("");
    setFailed("");
    try {
      const r = await fetch("/api/members", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      const body = await r.json();
      if (!r.ok) throw new Error(body.error);
      setMessage(body.message);
    } catch (e) {
      setFailed(e instanceof Error ? e.message : "Unable to connect.");
    } finally {
      setSending(false);
      setConfirming("");
    }
  }
  return (
    <section className="panel" aria-label="Members online">
      <h2>Who&apos;s online</h2>
      <p className="muted">
        {data && (
          <strong>
            {data.online} of {data.total} members online now.{" "}
          </strong>
        )}
        Updates by itself. Members can appear online for up to three minutes
        after closing the app.
      </p>
      <label>
        Find by name or email
        <input
          type="search"
          maxLength={254}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </label>
      {(error || failed) && (
        <div className="notice error" role="alert">
          {failed || error}
        </div>
      )}
      {message && (
        <div className="notice success" role="status">
          {message}
        </div>
      )}
      {data && (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Member</th>
                <th>Status</th>
                <th>Password</th>
              </tr>
            </thead>
            <tbody>
              {data.members.map((m) => (
                <tr key={m.id}>
                  <td>
                    <strong>{m.name || "New member"}</strong>
                    <br />
                    <span className="muted">{m.email}</span>
                  </td>
                  <td>
                    {m.online ? (
                      <span className="presence-online">Online</span>
                    ) : m.last_seen_at ? (
                      "Last seen " + new Date(m.last_seen_at).toLocaleString()
                    ) : (
                      "Not seen yet"
                    )}
                  </td>
                  <td>
                    {confirming === m.id ? (
                      <div className="row">
                        <button
                          type="button"
                          className="button secondary"
                          disabled={sending}
                          onClick={() => void sendReset(m.id)}
                        >
                          {sending ? "Sending…" : "Yes, send email"}
                        </button>
                        <button
                          type="button"
                          className="text-button"
                          disabled={sending}
                          onClick={() => setConfirming("")}
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        className="text-button"
                        disabled={sending}
                        aria-label={"Send password reset to " + m.email}
                        onClick={() => {
                          setMessage("");
                          setFailed("");
                          setConfirming(m.id);
                        }}
                      >
                        Send password reset
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!data.members.length && <p className="muted">No members found.</p>}
          {data.found > data.members.length && (
            <p className="muted">
              Showing {data.members.length} of {data.found}. Search to find
              anyone else.
            </p>
          )}
        </div>
      )}
    </section>
  );
}

"use client";
import { useEffect, useState } from "react";
import {
  linkCategories,
  type CreditAction,
  type CreditAdminData,
  type CreditOverview,
  type ListingLink,
} from "@/features/credits/domain";
import { purposeKey, purposes } from "@/features/credits/purposes";
import { field, Select } from "./ui";
import { WorkspaceLoader } from "./workspace-loader";
function useCredits<T>(query: string) {
  const [data, setData] = useState<T | null>(null),
    [message, setMessage] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/credits" + query, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (r) => {
        const body = await r.json();
        if (!r.ok) throw new Error(body.error);
        setData(body);
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      });
    return () => controller.abort();
  }, [query]);
  async function run(action: CreditAction, done: string) {
    if (busy) return false;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const r = await fetch("/api/credits", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(action),
      });
      const body = await r.json();
      if (!r.ok) throw new Error(body.error ?? "Unable to save.");
      setData(body);
      setMessage(done);
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }
  const status = (
    <>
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
    </>
  );
  return { data, run, busy, status, setMessage, failed: Boolean(error) };
}
const when = (value: string) => new Date(value).toLocaleString();
export function Credits() {
  const { data, run, busy, status, setMessage, failed } =
    useCredits<CreditOverview>("");
  const [purpose, setPurpose] = useState("");
  if (!data) return failed ? status : <WorkspaceLoader />;
  const link =
    window.location.origin +
    "/signup?ref=" +
    data.code +
    (purpose && "&for=" + purpose);
  return (
    <>
      {status}
      <div className="stats">
        {[
          ["Credit balance", data.balance],
          ["People who joined", data.joined],
          ["Finished onboarding", data.completed],
        ].map(([label, value]) => (
          <article className="stat" key={label}>
            <span>{label}</span>
            <strong>{value}</strong>
          </article>
        ))}
      </div>
      <section className="panel">
        <h2>Invite people, earn credits</h2>
        <p>
          Share your link. You earn {data.referral_credits} credits when someone
          new joins with it, confirms their email and finishes onboarding.
        </p>
        <label>
          What is this link for?
          <select value={purpose} onChange={(e) => setPurpose(e.target.value)}>
            <option value="">Anything on Netcozy</option>
            {Object.entries(purposes).map(([key, p]) => (
              <option key={key} value={key}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
        {purpose && (
          <p className="fine">
            Their profile is filled in for{" "}
            {purposes[purpose].label.toLowerCase()}, and they go straight to
            that page after onboarding.
          </p>
        )}
        <label>
          Your referral link
          <input readOnly value={link} onFocus={(e) => e.target.select()} />
        </label>
        <button
          className="button"
          onClick={() =>
            void navigator.clipboard
              .writeText(link)
              .then(() => setMessage("Referral link copied."))
              .catch(() => setMessage("Select the link above to copy it."))
          }
        >
          Copy link
        </button>
        <p className="fine">
          Credits are for use inside Netcozy and cannot be withdrawn.
        </p>
      </section>
      <section className="panel">
        <h2>Daily limits</h2>
        <p className="muted">
          Free allowances reset at midnight UTC. Extras bought with credits are
          used after the free allowance and do not expire.
        </p>
        {data.features.map((f) => (
          <form
            key={f.id}
            className="inline-form list-row"
            onSubmit={(e) => {
              e.preventDefault();
              void run(
                {
                  action: "spend",
                  feature: f.id,
                  credits: Number(
                    field(new FormData(e.currentTarget), "credits"),
                  ),
                },
                "Extras added.",
              );
            }}
          >
            <div>
              <strong>{f.label}</strong>
              <p>
                {Math.min(f.used, f.free_per_day)} of {f.free_per_day} free used
                today · {f.extra} extra available
              </p>
            </div>
            <label>
              Credits to use (1 credit = {f.extra_per_credit} more)
              <input
                name="credits"
                type="number"
                min={1}
                max={1000}
                defaultValue={1}
                required
              />
            </label>
            <button
              className="button secondary"
              disabled={busy || data.balance < 1}
            >
              Use credits
            </button>
          </form>
        ))}
      </section>
      <section className="panel">
        <h2>Partner links</h2>
        <p>
          Attach an outside link, such as your own referral link for tickets,
          travel or real estate, to one of your published listings. An
          administrator checks each link before members see it. We count the
          visits; purchases on the other site are not visible to Netcozy.
        </p>
        {data.listings.length ? (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const form = e.currentTarget,
                f = new FormData(form);
              if (
                await run(
                  {
                    action: "link-add",
                    listing_id: field(f, "listing_id"),
                    title: field(f, "title"),
                    category: field(
                      f,
                      "category",
                    ) as (typeof linkCategories)[number],
                    url: field(f, "url"),
                  },
                  "Link sent for approval.",
                )
              )
                form.reset();
            }}
          >
            <div className="form-grid">
              <label>
                Listing
                <select name="listing_id">
                  {data.listings.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.title}
                    </option>
                  ))}
                </select>
              </label>
              <Select
                name="category"
                label="Link type"
                options={linkCategories}
              />
              <label>
                Link title
                <input name="title" required minLength={3} maxLength={100} />
              </label>
              <label>
                Link address
                <input
                  name="url"
                  type="url"
                  required
                  maxLength={500}
                  placeholder="https://"
                />
              </label>
            </div>
            <button className="button" disabled={busy}>
              Add partner link
            </button>
          </form>
        ) : (
          <p className="muted">
            Publish a listing first, then you can attach links to it.
          </p>
        )}
        {data.links.map((l) => (
          <div className="list-row" key={l.id}>
            <div>
              <strong>{l.title}</strong>{" "}
              <span className="badge">{l.status}</span>
              <p className="fine">
                {l.listing} · {l.url}
              </p>
              <p>
                {l.clicks} clicks from {l.people} people
              </p>
            </div>
            <button
              className="text-button"
              disabled={busy}
              onClick={() => {
                if (window.confirm("Remove this link and its click history?"))
                  void run(
                    { action: "link-remove", id: l.id },
                    "Link removed.",
                  );
              }}
            >
              Remove
            </button>
          </div>
        ))}
      </section>
      <section className="panel">
        <h2>Credit history</h2>
        {!data.history.length && <p className="muted">No credits yet.</p>}
        {data.history.map((h) => (
          <div className="list-row" key={h.id}>
            <span>
              {h.detail}
              <br />
              <small>{when(h.created_at)}</small>
            </span>
            <strong>{h.amount > 0 ? "+" + h.amount : h.amount}</strong>
          </div>
        ))}
      </section>
    </>
  );
}
export function ListingLinks({ listing }: { listing: string }) {
  const [links, setLinks] = useState<ListingLink[]>([]);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/credits?listing=" + listing, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (r) => {
        if (r.ok) setLinks(await r.json());
      })
      .catch(() => {
        // The listing stays usable when its optional links cannot load.
      });
    return () => controller.abort();
  }, [listing]);
  if (!links.length) return null;
  return (
    <section aria-label="Partner links">
      <h3>Partner links</h3>
      {links.map((l) => (
        <p key={l.id}>
          <a href={"/go/" + l.id} target="_blank" rel="noopener noreferrer">
            {l.title} ↗
          </a>{" "}
          <span className="fine">
            {l.category.replace("_", " ").toLowerCase()} · opens {l.site}
          </span>
        </p>
      ))}
      <p className="fine">
        Added by the listing owner, who may earn a referral reward. Netcozy
        records that you opened the link.
      </p>
    </section>
  );
}
export function CreditAdmin() {
  const { data, run, busy, status } = useCredits<CreditAdminData>("?admin=1");
  const review = (id: string, status: "APPROVED" | "REJECTED") =>
    void run(
      { action: "admin", change: { action: "review", id, status } },
      "Link " + status.toLowerCase() + ".",
    );
  return (
    <section className="panel" aria-label="Credits and referrals">
      <h2>Credits & referrals</h2>
      {status}
      {data && (
        <>
          <form
            className="inline-form"
            onSubmit={(e) => {
              e.preventDefault();
              void run(
                {
                  action: "admin",
                  change: {
                    action: "reward",
                    referral_credits: Number(
                      field(new FormData(e.currentTarget), "referral_credits"),
                    ),
                  },
                },
                "Referral reward saved.",
              );
            }}
          >
            <label>
              Credits per completed referral
              <input
                name="referral_credits"
                type="number"
                min={0}
                max={10000}
                required
                defaultValue={data.referral_credits}
              />
            </label>
            <button className="button secondary" disabled={busy}>
              Save reward
            </button>
          </form>
          {data.features.map((f) => (
            <form
              key={f.id}
              className="inline-form"
              onSubmit={(e) => {
                e.preventDefault();
                const form = new FormData(e.currentTarget);
                void run(
                  {
                    action: "admin",
                    change: {
                      action: "feature",
                      id: f.id,
                      free_per_day: Number(field(form, "free_per_day")),
                      extra_per_credit: Number(field(form, "extra_per_credit")),
                    },
                  },
                  "Limit saved.",
                );
              }}
            >
              <label>
                {f.label}: free per day
                <input
                  name="free_per_day"
                  type="number"
                  min={0}
                  max={100000}
                  required
                  defaultValue={f.free_per_day}
                />
              </label>
              <label>
                {f.label}: extra per credit
                <input
                  name="extra_per_credit"
                  type="number"
                  min={1}
                  max={100000}
                  required
                  defaultValue={f.extra_per_credit}
                />
              </label>
              <button className="button secondary" disabled={busy}>
                Save limit
              </button>
            </form>
          ))}
          <h3>Partner links</h3>
          {!data.links.length && <p className="muted">No partner links yet.</p>}
          {data.links.map((l) => (
            <div className="list-row" key={l.id}>
              <div>
                <strong>{l.title}</strong>{" "}
                <span className="badge">{l.status}</span>
                <p className="fine">
                  {l.owner || "Member"} · {l.listing} · {l.clicks} clicks
                </p>
                <p className="fine">{l.url}</p>
              </div>
              <div className="row">
                {l.status !== "APPROVED" && (
                  <button
                    className="button secondary"
                    disabled={busy}
                    onClick={() => review(l.id, "APPROVED")}
                  >
                    Approve link
                  </button>
                )}
                {l.status !== "REJECTED" && (
                  <button
                    className="text-button"
                    disabled={busy}
                    onClick={() => review(l.id, "REJECTED")}
                  >
                    Reject link
                  </button>
                )}
              </div>
            </div>
          ))}
          <details>
            <summary>Latest link visits ({data.clicks.length})</summary>
            {data.clicks.map((c) => (
              <p key={c.id}>
                {c.person || "Member"} opened {c.title} · {when(c.created_at)}
              </p>
            ))}
          </details>
          <details>
            <summary>Latest referrals ({data.referrals.length})</summary>
            {data.referrals.map((r) => (
              <p key={r.id}>
                {r.referrer || "Member"} invited {r.referred || "New member"}
                {purposeKey(r.purpose) &&
                  " for " + purposes[r.purpose!].label.toLowerCase()}{" "}
                ·{" "}
                {r.rewarded_at
                  ? "Completed " + when(r.rewarded_at)
                  : "Joined " + when(r.created_at)}
              </p>
            ))}
          </details>
        </>
      )}
    </section>
  );
}

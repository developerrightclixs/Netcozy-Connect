"use client";
import { useEffect, useState } from "react";
import {
  axisTop,
  dayLabel,
  periods,
  type Analytics as Data,
  type SeriesKey,
} from "@/features/analytics/domain";
import { purposes } from "@/features/credits/purposes";
import { moduleLabels, type Module } from "@/features/modules/domain";
import { WorkspaceLoader } from "./workspace-loader";
const charts: [SeriesKey, string, string][] = [
  ["signups", "New members", "People who joined and confirmed their email."],
  ["signins", "Sign-ins", "Every successful sign-in, by any member."],
  ["listings", "New listings", "Listings created, including drafts."],
  [
    "responses",
    "Responses to listings",
    "Inquiries, job applications and event registrations.",
  ],
  ["visits", "Partner link visits", "Clicks on approved partner links."],
  ["referrals", "People invited", "People who joined with a referral link."],
];
const number = (n: number) => n.toLocaleString("en");
export function Analytics({ admin }: { admin: boolean }) {
  const [days, setDays] = useState<number>(30),
    [everyone, setEveryone] = useState(admin),
    [result, setResult] = useState<{ data: Data; everyone: boolean } | null>(
      null,
    ),
    [loaded, setLoaded] = useState(""),
    [error, setError] = useState("");
  const query = "?days=" + days + (everyone ? "&everyone" : "");
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/analytics" + query, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (r) => {
        const body = await r.json();
        if (!r.ok) throw new Error(body.error);
        setResult({ data: body, everyone: query.includes("everyone") });
        setLoaded(query);
        setError("");
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      });
    return () => controller.abort();
  }, [query]);
  const data = result?.data;
  return (
    <div className="analytics">
      <div className="analytics-filters">
        {admin && (
          <div role="group" aria-label="Whose activity">
            {[true, false].map((all) => (
              <button
                key={String(all)}
                type="button"
                className={"button " + (everyone === all ? "" : "secondary")}
                aria-pressed={everyone === all}
                onClick={() => setEveryone(all)}
              >
                {all ? "Whole platform" : "My activity"}
              </button>
            ))}
          </div>
        )}
        <div role="group" aria-label="Period">
          {periods.map((n) => (
            <button
              key={n}
              type="button"
              className={"button " + (days === n ? "" : "secondary")}
              aria-pressed={days === n}
              onClick={() => setDays(n)}
            >
              {n} days
            </button>
          ))}
        </div>
      </div>
      {error && (
        <div className="notice error" role="alert">
          {error}
        </div>
      )}
      {!data ? (
        !error && <WorkspaceLoader />
      ) : (
        <div
          className={loaded === query ? "" : "analytics-updating"}
          aria-busy={loaded !== query}
        >
          <Report data={data} everyone={result.everyone} />
        </div>
      )}
    </div>
  );
}
function Report({ data, everyone }: { data: Data; everyone: boolean }) {
  const t = data.totals;
  const tiles: [string, number][] = everyone
    ? [
        ["Members", t.members ?? 0],
        ["Finished onboarding", t.onboarded ?? 0],
        ["Published listings", t.published],
        ["Joined by referral", t.joined],
      ]
    : [
        ["Your published listings", t.published],
        ["People who joined with your link", t.joined],
        ["Of those, finished onboarding", t.completed],
      ];
  return (
    <>
      <h2>{everyone ? "Whole platform" : "Your activity"}, all time</h2>
      <div className="stats">
        {tiles.map(([label, value]) => (
          <article className="stat" key={label}>
            <span>{label}</span>
            <strong>{number(value)}</strong>
          </article>
        ))}
      </div>
      <h2>Last {data.series.visits?.daily.length} days</h2>
      <div className="analytics-grid">
        {charts.map(([key, title, detail]) => {
          const series = data.series[key];
          return (
            series && (
              <DailyChart
                key={key}
                title={title}
                detail={
                  key === "signins" && data.signins_since
                    ? "Every successful sign-in. Recorded since " +
                      dayLabel(data.signins_since.slice(0, 10), 0) +
                      "."
                    : detail
                }
                start={data.start}
                daily={series.daily}
                previous={series.previous}
              />
            )
          );
        })}
      </div>
      <section className="panel" aria-label="Listing results">
        <h2>{everyone ? "Most active listings" : "Your listings"}</h2>
        {data.listings.length ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Listing</th>
                  {everyone && <th>Member</th>}
                  <th>Status</th>
                  <th className="numeric">Responses</th>
                  <th className="numeric">Partner link visits</th>
                </tr>
              </thead>
              <tbody>
                {data.listings.map((l) => (
                  <tr key={l.id}>
                    <td>
                      <strong>{l.title}</strong>
                      <br />
                      <span className="muted">
                        {moduleLabels[l.module as Module]}
                      </span>
                    </td>
                    {everyone && <td>{l.owner}</td>}
                    <td>{status(l.status)}</td>
                    <td className="numeric">{number(l.responses)}</td>
                    <td className="numeric">{number(l.visits)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {data.listings.length === 20 && (
              <p className="fine">Showing the 20 most active.</p>
            )}
          </div>
        ) : (
          <p className="muted">No listings yet.</p>
        )}
      </section>
      <section className="panel" aria-label="Referral results">
        <h2>What invited people joined for</h2>
        <People
          heading="Joined for"
          rows={data.purposes.map((p) => ({
            id: p.purpose ?? "any",
            name: p.purpose
              ? (purposes[p.purpose]?.label ?? p.purpose)
              : "Anything on Netcozy",
            people: p.people,
            completed: p.completed,
          }))}
        />
        {data.referrers && (
          <>
            <h2>Top referrers</h2>
            <People heading="Member" rows={data.referrers} />
          </>
        )}
      </section>
    </>
  );
}
const status = (value: string) =>
  value[0] + value.slice(1).toLowerCase().replaceAll("_", " ");
function People({
  heading,
  rows,
}: {
  heading: string;
  rows: { id: string; name: string; people: number; completed: number }[];
}) {
  if (!rows.length)
    return <p className="muted">Nobody joined by referral in this period.</p>;
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>{heading}</th>
            <th className="numeric">Joined</th>
            <th className="numeric">Finished onboarding</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td>{r.name}</td>
              <td className="numeric">{number(r.people)}</td>
              <td className="numeric">{number(r.completed)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
function DailyChart({
  title,
  detail,
  start,
  daily,
  previous,
}: {
  title: string;
  detail: string;
  start: string;
  daily: number[];
  previous: number;
}) {
  const [active, setActive] = useState<number | null>(null);
  const total = daily.reduce((a, b) => a + b, 0),
    top = axisTop(daily),
    shown = active !== null && active < daily.length ? active : null;
  return (
    <section className="panel daily-chart" aria-label={title}>
      <h3>{title}</h3>
      <p className="muted">{detail}</p>
      <strong className="daily-total">{number(total)}</strong>
      <span className="muted">
        {number(previous)} in the {daily.length} days before
      </span>
      {total === 0 ? (
        <p className="daily-empty muted">Nothing in this period yet.</p>
      ) : (
        <>
          <div className="daily-plot" aria-hidden="true">
            <span className="daily-axis">{number(top)}</span>
            <span className="daily-axis daily-half">{number(top / 2)}</span>
            <div className="daily-bars" onPointerLeave={() => setActive(null)}>
              {daily.map((n, i) => (
                <div
                  key={i}
                  className={"daily-slot" + (shown === i ? " active" : "")}
                  onPointerEnter={() => setActive(i)}
                >
                  {n > 0 && <span style={{ height: (n / top) * 100 + "%" }} />}
                </div>
              ))}
            </div>
            {shown !== null && (
              <div
                className="daily-tip"
                style={
                  shown < daily.length / 2
                    ? { left: ((shown + 1) / daily.length) * 100 + "%" }
                    : { right: (1 - shown / daily.length) * 100 + "%" }
                }
              >
                <strong>{number(daily[shown])}</strong> {dayLabel(start, shown)}
              </div>
            )}
          </div>
          <div className="daily-dates muted" aria-hidden="true">
            <span>{dayLabel(start, 0)}</span>
            <span>{dayLabel(start, daily.length - 1)}</span>
          </div>
          <details>
            <summary>Show daily numbers</summary>
            <div className="daily-table">
              <table>
                <thead>
                  <tr>
                    <th>Day (UTC)</th>
                    <th className="numeric">{title}</th>
                  </tr>
                </thead>
                <tbody>
                  {daily
                    .map((n, i) => (
                      <tr key={i}>
                        <td>{dayLabel(start, i)}</td>
                        <td className="numeric">{number(n)}</td>
                      </tr>
                    ))
                    .reverse()}
                </tbody>
              </table>
            </div>
          </details>
        </>
      )}
    </section>
  );
}

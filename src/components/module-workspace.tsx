"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import type { ModuleData, Listing, Module } from "@/features/modules/domain";
import {
  marketModules,
  moduleLabels,
  formatPrice,
} from "@/features/modules/domain";
import { WorkspaceLoader } from "./workspace-loader";
import {
  ListingEditor,
  ListingManagement,
  AgentProfile,
} from "./module-listings";
import {
  TalentProfile,
  TalentMatches,
  ModuleInbox,
  EventTickets,
  ModuleReviews,
} from "./module-workflows";
import { NavIcon } from "./brand";
import { ListingLinks } from "./credits";
import { PartnerLinks } from "./partner-links";
import { BulkListings } from "./bulk-listings";
import { PhotoGallery } from "./listing-photos";
import { JobApplicants } from "./job-applicants";
import { field } from "./ui";
// `after` runs once the action is saved, before the page shows the new data.
export type ModuleRun = (
  action: string,
  data: unknown,
  after?: (result: unknown) => Promise<void>,
) => Promise<unknown>;
const importMessage = (r: { created: number; skipped: number }) =>
  `${r.created} ${r.created === 1 ? "draft" : "drafts"} created. ` +
  (r.skipped ? `${r.skipped} skipped, because you already have them. ` : "") +
  (r.created ? "Add photos below, then submit each one for review." : "");
export function ModuleWorkspace({ section }: { section: string }) {
  const router = useRouter(),
    lock = useRef(false);
  const initial =
    section === "talent" ? "TALENT" : section === "events" ? "EVENT" : "MARKET";
  // Referral links can open the marketplace on one category, or on the form
  // for creating a listing.
  const [start] = useState(() => {
    const query = new URLSearchParams(window.location.search),
      category = query.get("category") ?? "";
    return section === "marketplace"
      ? {
          category: marketModules.includes(category as Module)
            ? (category as Module)
            : null,
          listing: query.get("tab") === "listings",
        }
      : { category: null, listing: false };
  });
  const [filter, setFilter] = useState<string>(start.category ?? initial),
    [page, setPage] = useState(0),
    [ownedPage, setOwnedPage] = useState(0),
    [search, setSearch] = useState(""),
    [tab, setTab] = useState(start.listing ? "your listings" : "browse");
  const [data, setData] = useState<ModuleData | null>(null),
    [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<Listing | null>(null),
    [createKind, setCreateKind] = useState<Module>(
      section === "talent"
        ? "TALENT"
        : section === "events"
          ? "EVENT"
          : (start.category ?? "YACHT"),
    );
  const params = useCallback(
    () =>
      new URLSearchParams({
        module: filter,
        page: String(page),
        owned: String(ownedPage),
        q: search,
      }),
    [filter, page, ownedPage, search],
  );
  const load = useCallback(async () => {
    const r = await fetch("/api/modules?" + params(), { cache: "no-store" });
    if (r.status === 401) {
      router.replace("/login");
      return;
    }
    const body = await r.json();
    if (!r.ok) throw new Error(body.error ?? "Unable to load this module.");
    setData(body);
  }, [params, router]);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/modules?" + params(), {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (r) => {
        if (r.status === 401) {
          router.replace("/login");
          return;
        }
        const body = await r.json();
        if (!r.ok) throw new Error(body.error ?? "Unable to load module.");
        setData(body);
        setError("");
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      });
    return () => controller.abort();
  }, [params, router]);
  const run: ModuleRun = async (action, input, after) => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const r = await fetch("/api/modules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, data: input }),
      });
      const body = await r.json();
      if (!r.ok)
        throw new Error(body.error ?? "Unable to complete this action.");
      const problem = await after?.(body.result).then(
        () => "",
        (e: Error) => e.message,
      );
      await load();
      setSelected(null);
      if (problem) setError(problem);
      else
        setMessage(
          action === "register"
            ? "Registration recorded. Free or DEMO only; no payment was collected."
            : action === "listings-import"
              ? importMessage(body.result)
              : "Saved successfully.",
        );
      return body.result ?? true;
    } catch (e) {
      setError((e as Error).message);
      return undefined;
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  const relevant = (l: Listing) =>
    section === "talent"
      ? l.module === "TALENT"
      : section === "events"
        ? l.module === "EVENT"
        : marketModules.includes(l.module);
  return (
    <div className="module-workspace">
      <div className="notice">
        {section === "talent"
          ? "Opportunities and profiles are posted by members and are not verified by Netcozy."
          : section === "events"
            ? "Events are posted by members and are not verified by Netcozy. Only free registration is available for now."
            : "Listings are posted by members and are not verified by Netcozy. Check the seller and the item yourself before you pay anyone."}
      </div>
      <div
        className="filter-bar module-tabs"
        role="tablist"
        aria-label="Module sections"
      >
        {[
          "browse",
          "your listings",
          ...(section === "talent" &&
          data?.roles.some((r) =>
            ["RECRUITER", "ADMIN", "SUPER_ADMIN"].includes(r),
          )
            ? ["applicants"]
            : []),
          ...(section === "talent" ? ["talent profile", "matching"] : []),
          ...(section === "marketplace" ? ["agent profile"] : []),
          "inbox",
          ...(section === "events" ? ["tickets"] : []),
          ...(data?.roles.some((r) => ["ADMIN", "SUPER_ADMIN"].includes(r))
            ? ["reviews"]
            : []),
        ].map((t) => (
          <button
            role="tab"
            key={t}
            aria-selected={tab === t}
            className={"button " + (tab === t ? "" : "secondary")}
            onClick={() => {
              setTab(t);
              setSelected(null);
              setError("");
              setMessage("");
            }}
          >
            {t[0].toUpperCase() + t.slice(1)}
          </button>
        ))}
      </div>
      {error && (
        <div className="notice error" role="alert">
          {error}{" "}
          <button
            className="text-button"
            onClick={() => void load().catch((e) => setError(e.message))}
          >
            Reload module
          </button>
        </div>
      )}
      {message && (
        <div className="notice success" role="status">
          {message}
        </div>
      )}
      {section === "marketplace" && tab === "browse" && (
        <PartnerLinks
          title={
            filter === "PROPERTY"
              ? "Search live real estate"
              : "Search live yachts & aircraft"
          }
          categories={
            filter === "MARKET"
              ? ["YACHT", "AVIATION"]
              : filter === "YACHT" ||
                  filter === "AVIATION" ||
                  filter === "PROPERTY"
                ? [filter]
                : []
          }
        />
      )}
      {!data ? (
        !error && <WorkspaceLoader />
      ) : (
        <fieldset disabled={busy} className="workspace-fields" aria-busy={busy}>
          {tab === "browse" && (
            <>
              <form
                className="filter-bar property-search"
                onSubmit={(e) => {
                  e.preventDefault();
                  const f = new FormData(e.currentTarget);
                  setSearch(field(f, "search"));
                  setPage(0);
                }}
              >
                <label>
                  Search listings
                  <input name="search" maxLength={100} defaultValue={search} />
                </label>
                {section === "marketplace" && (
                  <label>
                    Marketplace category
                    <select
                      aria-label="Marketplace category"
                      value={filter}
                      onChange={(e) => {
                        setFilter(e.target.value);
                        setPage(0);
                      }}
                    >
                      <option value="MARKET">All marketplace</option>
                      {marketModules.map((m) => (
                        <option key={m} value={m}>
                          {moduleLabels[m]}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <button className="button secondary">Search</button>
              </form>
              <div className="section-heading">
                <h2>
                  {section === "talent"
                    ? "Recruitment opportunities"
                    : section === "events"
                      ? "Upcoming events"
                      : "Netcozy member listings"}
                </h2>
                <span className="fine">
                  {data.listings.length} listings on this page
                </span>
              </div>
              <div className="module-listing-grid">
                {data.listings.map((l) => (
                  <button
                    className="module-listing-card"
                    key={l.id}
                    onClick={() => setSelected(l)}
                  >
                    <span
                      className={
                        "module-card-art module-art-" + l.module.toLowerCase()
                      }
                    >
                      <span className="badge">
                        {l.is_demo
                          ? "DEMO · FICTITIOUS"
                          : "UNVERIFIED INVENTORY"}
                      </span>
                      <NavIcon
                        name={
                          l.module === "TALENT"
                            ? "matches"
                            : l.module === "EVENT"
                              ? "events"
                              : l.module === "VEHICLE"
                                ? "vehicles"
                                : l.module === "YACHT"
                                  ? "marketplace"
                                  : "properties"
                        }
                      />
                      <small>{moduleLabels[l.module]}</small>
                      {data.photos[l.id] && (
                        <Image
                          unoptimized
                          fill
                          src={data.photos[l.id][0].url}
                          alt=""
                        />
                      )}
                    </span>
                    <strong>{l.title}</strong>
                    <span>{l.region}</span>
                    <small>
                      {l.module === "EVENT"
                        ? new Date(String(l.facts.starts_at)).toLocaleString()
                        : l.module === "TALENT"
                          ? String(l.facts.kind)
                          : l.module === "VEHICLE"
                            ? String(l.facts.seller_type)
                            : String(l.facts.offer)}
                    </small>
                    <b>
                      {formatPrice(l.price_minor, l.currency)}
                      {l.module === "EVENT" ? " / ticket" : rentSuffix(l)}
                    </b>
                  </button>
                ))}
              </div>
              {!data.listings.length && (
                <div className="empty">
                  <h3>
                    {search || page
                      ? "No listings found"
                      : "No member listings yet"}
                  </h3>
                  <p>
                    {search || page
                      ? "Try another search, or create your own listing."
                      : section === "marketplace" && filter !== "VEHICLE"
                        ? "Use the live searches above, or be the first to list here."
                        : "Be the first to list here."}
                  </p>
                  <button
                    type="button"
                    className="button"
                    onClick={() => {
                      if (section === "marketplace" && filter !== "MARKET")
                        setCreateKind(filter as Module);
                      setTab("your listings");
                    }}
                  >
                    Create a listing
                  </button>
                </div>
              )}
              <div className="row">
                <button
                  className="button secondary"
                  disabled={!page}
                  onClick={() => setPage((p) => p - 1)}
                >
                  Previous
                </button>
                <span>Page {page + 1}</span>
                <button
                  className="button secondary"
                  disabled={!data.hasNext}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                </button>
              </div>
              {selected && (
                <ListingDetail
                  key={selected.id}
                  listing={selected}
                  data={data}
                  run={run}
                  close={() => setSelected(null)}
                />
              )}
            </>
          )}
          {tab === "your listings" && (
            <>
              <section className="panel">
                <h2>Create a listing</h2>
                <p>
                  You need the matching profile type: Seller, Recruiter or Event
                  organizer. Turn it on under{" "}
                  <Link href="/onboarding">Profile & goals</Link>. Broker
                  vehicle listings need the Agent role. All new listings start
                  as drafts.
                </p>
                {section === "marketplace" && (
                  <label>
                    Listing module
                    <select
                      aria-label="Listing module"
                      value={createKind}
                      onChange={(e) => setCreateKind(e.target.value as Module)}
                    >
                      {marketModules.map((m) => (
                        <option value={m} key={m}>
                          {moduleLabels[m]}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <ListingEditor
                  key={createKind}
                  kind={createKind}
                  data={data}
                  run={run}
                />
              </section>
              {section === "marketplace" && (
                <BulkListings
                  key={"bulk-" + createKind}
                  kind={createKind}
                  roles={data.roles}
                  run={run}
                />
              )}
              <ListingManagement
                data={data}
                listings={data.owned.filter(relevant)}
                run={run}
                refresh={load}
              />
              {(ownedPage > 0 || data.ownedMore) && (
                <div className="row">
                  <button
                    className="button secondary"
                    disabled={ownedPage === 0}
                    onClick={() => setOwnedPage((p) => p - 1)}
                  >
                    Newer listings
                  </button>
                  <span>Page {ownedPage + 1} of your listings</span>
                  <button
                    className="button secondary"
                    disabled={!data.ownedMore}
                    onClick={() => setOwnedPage((p) => p + 1)}
                  >
                    Older listings
                  </button>
                </div>
              )}
              {section === "marketplace" && (
                <section className="panel">
                  <h2>Your agent assignments</h2>
                  {!data.assignments.length && (
                    <p>No listings are assigned to you.</p>
                  )}
                  {data.assignments.map((l) => (
                    <article className="claim-row" key={l.id}>
                      <h3>
                        {l.title} · v{l.revision}
                      </h3>
                      <p>{l.summary}</p>
                      <PhotoGallery
                        photos={data.photos[l.id]}
                        title={l.title}
                      />
                      <Facts listing={l} />
                      <p>
                        Content status: {l.status}.{" "}
                        {l.is_demo
                          ? "DEMO · Fictitious inventory."
                          : "Inventory and identity remain unverified."}
                      </p>
                      {l.agent_accepted_revision === l.revision ? (
                        <span className="badge">Current revision accepted</span>
                      ) : (
                        <button
                          className="button secondary"
                          onClick={() =>
                            void run("listing-action", {
                              id: l.id,
                              action: "accept-agent",
                            })
                          }
                        >
                          Accept agent assignment
                        </button>
                      )}
                    </article>
                  ))}
                </section>
              )}
            </>
          )}
          {tab === "applicants" && <JobApplicants />}
          {tab === "talent profile" && <TalentProfile data={data} run={run} />}
          {tab === "matching" && <TalentMatches data={data} />}
          {tab === "agent profile" && <AgentProfile data={data} run={run} />}
          {tab === "inbox" && <ModuleInbox data={data} run={run} />}
          {tab === "tickets" && <EventTickets data={data} run={run} />}
          {tab === "reviews" && <ModuleReviews data={data} run={run} />}
        </fieldset>
      )}
    </div>
  );
}
const rentSuffix = (l: Listing) =>
  l.module === "PROPERTY" && l.facts.offer === "RENT" && l.price_minor !== null
    ? " / month"
    : "";
export function Facts({ listing }: { listing: Listing }) {
  return (
    <dl className="property-payload">
      {Object.entries(listing.facts).map(([k, v]) => (
        <div key={k}>
          <dt>{k.replaceAll("_", " ")}</dt>
          <dd>
            {Array.isArray(v)
              ? v.join(", ")
              : typeof v === "boolean"
                ? v
                  ? "Yes"
                  : "No"
                : k.endsWith("_at")
                  ? new Date(String(v)).toLocaleString()
                  : String(v)}
          </dd>
        </div>
      ))}
    </dl>
  );
}
function ListingDetail({
  listing: l,
  data,
  run,
  close,
}: {
  listing: Listing;
  data: ModuleData;
  run: ModuleRun;
  close: () => void;
}) {
  const requestKey = useRef(crypto.randomUUID());
  return (
    <section className="panel module-detail" aria-label="Listing detail">
      <div className="section-heading">
        <h2>{l.title}</h2>
        <button className="text-button" onClick={close}>
          Close details
        </button>
      </div>
      <span className={"badge " + (l.is_demo ? "demo" : "")}>
        {l.is_demo ? "DEMO · FICTITIOUS" : "SUPPLIED · UNVERIFIED"}
      </span>
      <PhotoGallery photos={data.photos[l.id]} title={l.title} />
      <p>{l.summary}</p>
      <p>
        {l.region} · {formatPrice(l.price_minor, l.currency)}
        {rentSuffix(l)}
      </p>
      <Facts listing={l} />
      <ListingLinks listing={l.id} />
      {l.status === "PUBLISHED" && !l.is_demo && data.jobForms[l.id] && (
        <p>
          <a
            className="button"
            href={"/jobs/" + l.id}
            target="_blank"
            rel="noopener"
          >
            {l.owner_id === data.userId
              ? "Open public job page"
              : "Apply with your CV"}
          </a>
        </p>
      )}
      {l.module === "TALENT" &&
        (l.owner_id && l.owner_id !== data.userId ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void run("apply", {
                listing_id: l.id,
                message: field(new FormData(e.currentTarget), "message"),
              });
            }}
          >
            <p>
              A matching opted-in talent profile and current platform matching
              consent are required. Your message and current talent profile
              snapshot are shared privately with the recruiter and retained with
              the application.
            </p>
            <label>
              Application message
              <textarea
                name="message"
                minLength={10}
                maxLength={2000}
                required
              />
            </label>
            <button
              className="button"
              disabled={
                !data.candidate?.discoverable ||
                !data.matchingConsent ||
                data.applications.some(
                  (a) =>
                    a.listing_id === l.id && a.applicant_id === data.userId,
                )
              }
            >
              Apply to opportunity
            </button>
          </form>
        ) : (
          <p>
            {l.owner_id
              ? "You own this opportunity."
              : "Global demo opportunity: browse matching only. No real employer or application destination exists."}
          </p>
        ))}
      {marketModules.includes(l.module) &&
        (l.owner_id && l.owner_id !== data.userId ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              void run("inquiry", {
                listing_id: l.id,
                message: field(f, "message"),
                attested: f.has("attested"),
              });
            }}
          >
            <p>
              Private in-app inquiry to the owner
              {l.agent_id ? " and currently assigned agent" : ""}. No external
              message is sent.
            </p>
            <label>
              Inquiry message
              <textarea
                name="message"
                minLength={10}
                maxLength={2000}
                required
              />
            </label>
            <label className="checkbox">
              <input type="checkbox" name="attested" required />I consent to
              share this inquiry with the owner and assigned agent
            </label>
            <button
              className="button"
              disabled={
                !data.matchingConsent ||
                data.inquiries.some(
                  (r) => r.listing_id === l.id && r.sender_id === data.userId,
                )
              }
            >
              Request details
            </button>
          </form>
        ) : (
          <p>
            {l.owner_id
              ? "You own this listing."
              : "Global DEMO listing: no real seller, agent or inquiry destination."}
          </p>
        ))}
      {l.module === "EVENT" && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            void run("register", {
              listing_id: l.id,
              request_key: requestKey.current,
              quantity: Number(field(f, "quantity")),
              attested: f.has("attested"),
              demo_attestation: f.has("demo_attestation"),
            });
          }}
        >
          <h3>
            {l.is_demo
              ? "Demo registration"
              : Number(l.price_minor) === 0
                ? "Free registration"
                : "Paid checkout unavailable"}
          </h3>
          <p>
            {l.is_demo
              ? "Simulation only. No charge or real admission."
              : Number(l.price_minor) > 0
                ? "Live payment is blocked until a provider is configured. No card details are collected."
                : "Registration issues a free ticket; no payment is collected."}
          </p>
          <label>
            Ticket quantity
            <input
              name="quantity"
              type="number"
              min={1}
              max={5}
              step={1}
              defaultValue={1}
              required
            />
          </label>
          <label className="checkbox">
            <input name="attested" type="checkbox" required />I agree to
            register for the event shown above
          </label>
          {l.is_demo && (
            <label className="checkbox">
              <input name="demo_attestation" type="checkbox" required />I
              understand this is DEMO checkout with no charge or real admission
            </label>
          )}
          <button
            className="button"
            disabled={!l.is_demo && Number(l.price_minor) > 0}
          >
            {l.is_demo
              ? "Simulate checkout"
              : Number(l.price_minor) > 0
                ? "Live checkout blocked"
                : "Register free"}
          </button>
        </form>
      )}
    </section>
  );
}

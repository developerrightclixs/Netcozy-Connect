"use client";
import { useState } from "react";
import type { Module, ModuleData, Listing } from "@/features/modules/domain";
import { moduleLabels, formatPrice } from "@/features/modules/domain";
import { specs } from "@/features/modules/specs";
import type { ModuleRun } from "./module-workspace";
import {
  PhotoManager,
  PhotoPicker,
  sendNewPhotos,
  type NewPhoto,
} from "./listing-photos";
import { draftFields, JobFieldsEditor, savedFields } from "./job-fields-editor";
import { field } from "./ui";
function localDate(value: unknown) {
  if (!value) return "";
  const d = new Date(String(value));
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
}
export function ListingEditor({
  kind,
  data,
  run,
  listing: l,
}: {
  kind: Module;
  data: ModuleData;
  run: ModuleRun;
  listing?: Listing;
}) {
  const [photos, setPhotos] = useState<NewPhoto[]>([]),
    [reading, setReading] = useState(false),
    [saving, setSaving] = useState(false),
    [demo, setDemo] = useState(l?.is_demo ?? false),
    [fields, setFields] = useState(() =>
      draftFields(l ? data.jobForms[l.id] : []),
    );
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        const form = e.currentTarget,
          f = new FormData(form);
        const facts = Object.fromEntries(
          specs[kind].map((s) => [
            s.key,
            s.type === "checkbox"
              ? f.has(s.key)
              : s.type === "number"
                ? Number(field(f, s.key))
                : s.type === "datetime-local"
                  ? new Date(field(f, s.key)).toISOString()
                  : s.key === "skills"
                    ? field(f, s.key)
                        .split(",")
                        .map((v) => v.trim())
                        .filter(Boolean)
                    : field(f, s.key),
          ]),
        );
        const price = field(f, "price");
        const input = {
          ...(l ? { id: l.id } : {}),
          module: kind,
          title: field(f, "title"),
          region: field(f, "region"),
          summary: field(f, "summary"),
          facts,
          price_minor: price === "" ? null : Math.round(Number(price) * 100),
          currency: field(f, "currency"),
          is_demo: l?.is_demo ?? f.has("is_demo"),
          agent_id: f.get("agent_id") || null,
        };
        setSaving(true);
        const saved =
          kind === "TALENT"
            ? await run("job-save", {
                listing: input,
                fields: savedFields(fields),
              })
            : await run("listing-save", input, async (result) => {
                if (!l) await sendNewPhotos((result as Listing).id, photos);
              });
        setSaving(false);
        // Empty the form, so saving again does not make a second listing.
        if (saved && !l) {
          photos.forEach((p) => URL.revokeObjectURL(p.url));
          setPhotos([]);
          setFields([]);
          setDemo(false);
          form.reset();
        }
      }}
    >
      <div className="form-grid">
        <label>
          Listing title
          <input
            name="title"
            required
            minLength={3}
            maxLength={140}
            defaultValue={l?.title}
          />
        </label>
        <label>
          Listing region
          <input
            name="region"
            required
            minLength={2}
            maxLength={100}
            defaultValue={l?.region}
            placeholder={kind === "PROPERTY" ? "City, country" : undefined}
          />
        </label>
      </div>
      <label>
        Listing description
        <textarea
          name="summary"
          aria-label="Listing description"
          required
          minLength={10}
          maxLength={2000}
          defaultValue={l?.summary}
        />
      </label>
      <div className="form-grid">
        {specs[kind].map((s) => (
          <label
            key={s.key}
            className={s.type === "checkbox" ? "checkbox" : ""}
          >
            {s.type === "checkbox" ? (
              <>
                <input
                  type="checkbox"
                  name={s.key}
                  defaultChecked={Boolean(l?.facts[s.key])}
                />
                {s.label}
              </>
            ) : (
              <>
                {s.label}
                {s.options ? (
                  <select
                    name={s.key}
                    aria-label={s.label}
                    defaultValue={String(l?.facts[s.key] ?? s.options[0])}
                  >
                    {s.options.map((o) => (
                      <option value={o} key={o}>
                        {o}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    name={s.key}
                    aria-label={s.label}
                    type={s.type ?? "text"}
                    required
                    maxLength={
                      s.key === "engagement"
                        ? 240
                        : s.key === "skills"
                          ? 1000
                          : s.key === "venue"
                            ? 240
                            : 100
                    }
                    min={s.min}
                    max={s.max}
                    step={s.step ?? "1"}
                    defaultValue={
                      s.type === "datetime-local"
                        ? localDate(l?.facts[s.key])
                        : Array.isArray(l?.facts[s.key])
                          ? (l!.facts[s.key] as string[]).join(", ")
                          : String(l?.facts[s.key] ?? "")
                    }
                  />
                )}
              </>
            )}
          </label>
        ))}
      </div>
      <div className="form-grid">
        <label>
          {kind === "TALENT"
            ? "Compensation amount"
            : kind === "EVENT"
              ? "Price per ticket"
              : kind === "PROPERTY"
                ? "Asking price / rent per month"
                : "Asking price / charter rate"}
          <input
            name="price"
            type="number"
            min={0}
            max={1000000000}
            step="0.01"
            required={["EVENT", "TALENT"].includes(kind)}
            defaultValue={
              l?.price_minor == null ? "" : Number(l.price_minor) / 100
            }
          />
        </label>
        <label>
          Currency
          <select name="currency" defaultValue={l?.currency ?? "USD"}>
            {["USD", "PKR", "EUR", "GBP"].map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
      </div>
      {["YACHT", "AVIATION"].includes(kind) && data.agents.length > 0 && (
        <label>
          Assigned agent
          <select
            name="agent_id"
            aria-label="Assigned agent"
            defaultValue={l?.agent_id ?? ""}
          >
            <option value="">No agent, I will handle it myself</option>
            {data.agents
              .filter((a) => a.active)
              .map((a) => (
                <option key={a.owner_id} value={a.owner_id}>
                  {a.display_name} · {a.business_name}
                </option>
              ))}
          </select>
        </label>
      )}
      {kind === "TALENT" && (
        <JobFieldsEditor fields={fields} setFields={setFields} />
      )}
      {!l && (
        <label className="checkbox">
          <input
            type="checkbox"
            name="is_demo"
            checked={demo}
            onChange={(e) => setDemo(e.target.checked)}
          />
          This is a made-up example (shown as DEMO, cannot be changed later)
        </label>
      )}
      {kind === "TALENT" && demo && (
        <p className="notice error" role="alert">
          {l
            ? "This is a DEMO job. It will not appear on the public jobs page and nobody can apply online. For a real job, create a new one and leave the made-up example box empty."
            : "This job will not appear on the public jobs page and nobody can apply online. For a real job, clear the made-up example box."}
        </p>
      )}
      <p className="fine">
        Submitted facts are unverified. Edits create a new draft and invalidate
        content approval and agent acceptance. Events with active orders must be
        cancelled before editing.
      </p>
      {kind === "TALENT" && (
        <p className="fine">
          Once an administrator approves it, this job gets a public page that
          anyone can open and apply on without an account. Made-up examples stay
          inside the workspace.
        </p>
      )}
      {!l && kind !== "TALENT" && (
        <PhotoPicker
          photos={photos}
          setPhotos={setPhotos}
          reading={reading}
          setReading={setReading}
        />
      )}
      <button className="button secondary" disabled={reading}>
        {saving ? "Saving…" : l ? "Save revised listing" : "Save listing draft"}
      </button>
    </form>
  );
}
export function ListingManagement({
  data,
  listings,
  run,
  refresh,
}: {
  data: ModuleData;
  listings: Listing[];
  run: ModuleRun;
  refresh: () => Promise<void>;
}) {
  // Super administrators publish their own jobs; the database checks it again.
  const canPublish = (l: Listing) =>
    l.module === "TALENT" &&
    data.roles.includes("SUPER_ADMIN") &&
    ["DRAFT", "PENDING_REVIEW"].includes(l.status) &&
    !!data.jobForms[l.id];
  return (
    <section className="panel">
      <h2>Your listing drafts & publications</h2>
      <p className="fine">
        Content approval is separate from identity/inventory verification.
      </p>
      {!listings.length && <p>No listings yet.</p>}
      {listings.map((l) => (
        <article className="claim-row" key={l.id}>
          <h3>
            {l.title} <span className="badge">{l.status}</span>
          </h3>
          <p>
            {moduleLabels[l.module]} · {l.is_demo ? "DEMO · " : ""}Revision{" "}
            {l.revision} · {formatPrice(l.price_minor, l.currency)}
          </p>
          {l.agent_id && (
            <p>
              Agent:{" "}
              {data.agents.find((a) => a.owner_id === l.agent_id)
                ?.display_name ?? l.agent_id}{" "}
              ·{" "}
              {l.agent_accepted_revision === l.revision
                ? "Current revision accepted"
                : "Acceptance required"}
            </p>
          )}
          {l.status === "PUBLISHED" && !l.is_demo && data.jobForms[l.id] && (
            <JobLink id={l.id} />
          )}
          {l.module === "TALENT" &&
            l.status === "PUBLISHED" &&
            !l.is_demo &&
            !data.jobForms[l.id] && (
              <p className="fine">
                This job has no public page yet. Open Edit listing, save it and
                submit it again to accept applications with a CV.
              </p>
            )}
          {l.module !== "TALENT" && l.status !== "ARCHIVED" && (
            <PhotoManager
              listing={l}
              photos={data.photos[l.id]}
              run={run}
              refresh={refresh}
            />
          )}
          {l.status === "PENDING_REVIEW" && (
            <p className="fine">
              {canPublish(l)
                ? "Waiting for approval. As a super administrator you can publish it yourself."
                : "Waiting for another administrator to approve it. You cannot approve your own listing."}
            </p>
          )}
          <details>
            <summary>Edit listing</summary>
            <ListingEditor
              key={l.revision}
              kind={l.module}
              listing={l}
              data={data}
              run={run}
            />
          </details>
          <div className="row property-actions">
            {canPublish(l) && (
              <button
                className="button"
                onClick={() => {
                  if (
                    window.confirm(
                      l.is_demo
                        ? `Publish "${l.title}" as a DEMO job? It stays inside the workspace.`
                        : `Publish "${l.title}" now? Anyone can open it and apply.`,
                    )
                  )
                    void run("job-publish", { job: l.id });
                }}
              >
                Publish now
              </button>
            )}
            {l.status === "DRAFT" && !canPublish(l) && (
              <button
                className="button"
                onClick={() =>
                  void run("listing-action", { id: l.id, action: "submit" })
                }
              >
                Submit listing for review
              </button>
            )}
            {l.status !== "ARCHIVED" && (
              <button
                className="button secondary"
                onClick={() =>
                  void run("listing-action", { id: l.id, action: "archive" })
                }
              >
                Archive listing
              </button>
            )}
          </div>
          {data.reviews
            .filter((r) => r.listing_id === l.id)
            .map((r) => (
              <p className="fine" key={r.id}>
                v{r.revision} · {r.decision} · {r.note}
              </p>
            ))}
        </article>
      ))}
    </section>
  );
}
function JobLink({ id }: { id: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="row">
      <a href={"/jobs/" + id} target="_blank" rel="noopener">
        Open public job page
      </a>
      <button
        type="button"
        className="text-button"
        onClick={() =>
          void navigator.clipboard
            .writeText(window.location.origin + "/jobs/" + id)
            .then(() => setCopied(true))
            .catch(() => setCopied(false))
        }
      >
        {copied ? "Link copied" : "Copy link"}
      </button>
    </div>
  );
}
export function AgentProfile({
  data,
  run,
}: {
  data: ModuleData;
  run: ModuleRun;
}) {
  const a = data.agents.find((a) => a.owner_id === data.userId);
  return (
    <section className="panel">
      <h2>Agent assignment preferences</h2>
      <p>
        An administrator must first assign your AGENT role. Opting in lets
        listing owners request your involvement; each listing revision still
        requires your explicit acceptance. This does not verify professional
        credentials.
      </p>
      <form
        key={(a?.updated_at as string) ?? "new"}
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          void run("agent-save", {
            display_name: field(f, "display_name"),
            business_name: field(f, "business_name"),
            active: f.has("active"),
          });
        }}
      >
        <label>
          Agent display name
          <input
            name="display_name"
            minLength={2}
            maxLength={100}
            required
            defaultValue={a?.display_name}
          />
        </label>
        <label>
          Agent business name
          <input
            name="business_name"
            maxLength={140}
            defaultValue={a?.business_name}
          />
        </label>
        <label className="checkbox">
          <input name="active" type="checkbox" defaultChecked={a?.active} />I
          opt in to receive assignment requests
        </label>
        <button className="button">Save agent preferences</button>
      </form>
    </section>
  );
}

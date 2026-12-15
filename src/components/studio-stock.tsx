"use client";

import { useState } from "react";

type StockItem = {
  id: number;
  title: string;
  creator: string;
  source: string;
  preview: string;
};

export function StockSearch({
  run,
}: {
  run: (action: string, data: FormData) => Promise<unknown>;
}) {
  const [result, setResult] = useState<{
    kind: string;
    items: StockItem[];
  } | null>(null);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState("");
  return (
    <details>
      <summary>Find stock media on Pexels</summary>
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          if (searching) return;
          const form = new FormData(event.currentTarget);
          const kind = String(form.get("kind"));
          const params = new URLSearchParams({
            q: String(form.get("q")),
            kind,
          });
          setSearching(true);
          setError("");
          setResult(null);
          try {
            const response = await fetch("/api/studio/stock?" + params);
            const body = await response.json();
            if (!response.ok)
              throw new Error(body.error ?? "Stock search failed.");
            setResult({ kind, items: body.items });
          } catch (error) {
            setError(
              error instanceof Error ? error.message : "Stock search failed.",
            );
          } finally {
            setSearching(false);
          }
        }}
      >
        <label>
          Search terms
          <input name="q" required minLength={2} maxLength={100} />
        </label>
        <label>
          Media type
          <select name="kind">
            <option value="photo">Photos</option>
            <option value="video">Videos</option>
          </select>
        </label>
        <button className="button secondary" disabled={searching}>
          {searching ? "Searching…" : "Search Pexels"}
        </button>
      </form>
      {error && <p role="alert">{error}</p>}
      {result?.items.length === 0 && (
        <p role="status">No matching stock media.</p>
      )}
      <div className="studio-library">
        {result?.items.map((item) => (
          <article className="panel" key={item.id}>
            <a href={item.source} target="_blank" rel="noreferrer">
              {/* Pexels delivers these previews directly from its image CDN. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                className="studio-stock-preview"
                src={item.preview}
                alt={item.title}
                loading="lazy"
                referrerPolicy="no-referrer"
              />
              <span>{item.creator} on Pexels</span>
            </a>
            {result.kind === "photo" && (
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  const form = event.currentTarget;
                  const data = new FormData(form);
                  data.set("pexels_id", String(item.id));
                  void run("asset-import", data).then((value) => {
                    if (value) form.reset();
                  });
                }}
              >
                <label className="check">
                  <input type="checkbox" name="acknowledge" required />I can use
                  this photo in my marketing materials.
                </label>
                <button className="button secondary">Import photo</button>
              </form>
            )}
          </article>
        ))}
      </div>
    </details>
  );
}

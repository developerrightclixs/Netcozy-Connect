"use client";

import { useState, type FormEvent } from "react";
import { Empty } from "./ui";

type Study = { id: string; title: string; status: string };

export function StudyDirectory() {
  const [studies, setStudies] = useState<Study[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const term = String(new FormData(event.currentTarget).get("q")).trim();
    setStudies(null);
    setError("");
    setBusy(true);
    try {
      const response = await fetch(
        "/api/studies?" + new URLSearchParams({ q: term }),
      );
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      setStudies(result.studies);
    } catch (failure) {
      setError(
        failure instanceof Error && failure.message
          ? failure.message
          : "Unable to load study records.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel">
      <h2>Clinical study directory</h2>
      <p>
        Search public study records by condition, keyword, or study ID. Search
        terms are sent to ClinicalTrials.gov. Use public keywords and study IDs.
      </p>
      <form onSubmit={search}>
        <label>
          Study search
          <input
            name="q"
            type="search"
            placeholder="e.g. asthma or NCT02046759"
            minLength={2}
            maxLength={100}
            required
            disabled={busy}
          />
        </label>
        <button className="button" disabled={busy}>
          Search studies
        </button>
      </form>
      {busy && <p role="status">Searching ClinicalTrials.gov…</p>}
      {error && <p role="alert">{error}</p>}
      {studies?.length === 0 && (
        <Empty title="No studies found">Try another keyword or study ID.</Empty>
      )}
      {!!studies?.length && (
        <>
          <p role="status">Showing {studies.length} study records.</p>
          <ul>
            {studies.map((study) => (
              <li key={study.id}>
                <a href={`https://clinicaltrials.gov/study/${study.id}`}>
                  {study.title}
                </a>
                <p>
                  {study.id} · {study.status.toLowerCase().replaceAll("_", " ")}
                </p>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

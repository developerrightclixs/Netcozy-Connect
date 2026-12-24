"use client";
import Link from "next/link";
import { useState } from "react";
import {
  bulkColumns,
  bulkTemplate,
  decodeCsv,
  MAX_BULK,
  readListings,
  type BulkRow,
} from "@/features/modules/bulk";
import { moduleLabels, type Module } from "@/features/modules/domain";
import type { ModuleRun } from "./module-workspace";
export function BulkListings({
  kind,
  roles,
  run,
}: {
  kind: Module;
  roles: string[];
  run: ModuleRun;
}) {
  const [rows, setRows] = useState<BulkRow[]>([]),
    [error, setError] = useState("");
  const wrong = rows.filter((r) => r.problems.length).length;
  const seller =
    roles.includes("SELLER") ||
    (roles.includes("AGENT") && kind !== "PROPERTY");
  async function open(file: File) {
    setRows([]);
    setError("");
    try {
      if (file.size > 1000000) throw new Error("This file is too large.");
      setRows(
        readListings(kind, decodeCsv(new Uint8Array(await file.arrayBuffer()))),
      );
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <section className="panel" aria-label="Add many listings">
      <h2>Add many listings at once</h2>
      {!seller ? (
        <p>
          Turn on the Seller profile type under{" "}
          <Link href="/onboarding">Profile & goals</Link> first.
        </p>
      ) : (
        <>
          <p>
            Fill in the sample file in Excel or Google Sheets, one listing per
            row, and save it as CSV. You can add up to {MAX_BULK} at a time.
            They are saved as drafts, so you can add photos before you submit
            them for review.
          </p>
          <p>
            <a
              href={
                "data:text/csv;charset=utf-8," +
                encodeURIComponent(bulkTemplate(kind))
              }
              download={
                "netcozy-" +
                moduleLabels[kind].toLowerCase().replace(" ", "-") +
                ".csv"
              }
            >
              Download the sample file for {moduleLabels[kind]}
            </a>
          </p>
          <details>
            <summary>What to write in each column</summary>
            <div className="table-wrap">
              <table>
                <tbody>
                  {bulkColumns(kind).map((c) => (
                    <tr key={c.key}>
                      <td>
                        <strong>{c.key}</strong>
                      </td>
                      <td>{c.label}</td>
                      <td>{c.help}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
          <label>
            Your CSV file for {moduleLabels[kind]}
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) void open(file);
              }}
            />
          </label>
          {error && (
            <div className="notice error" role="alert">
              {error}
            </div>
          )}
          {rows.length > 0 && (
            <>
              <p role="status">
                {wrong
                  ? `${wrong} of ${rows.length} rows need a correction. Fix them in your file and choose it again. Nothing has been saved.`
                  : `${rows.length} listings are ready. Nothing is saved until you press the button below.`}
              </p>
              <div className="table-wrap bulk-rows">
                <table>
                  <thead>
                    <tr>
                      <th>Row</th>
                      <th>Title</th>
                      <th>Region</th>
                      <th>Price</th>
                      <th>Check</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r.line}>
                        <td>{r.line}</td>
                        <td>{r.title}</td>
                        <td>{r.region}</td>
                        <td>{r.price}</td>
                        <td className={r.problems.length ? "bulk-problem" : ""}>
                          {r.problems.join(" ") || "Ready"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="row">
                <button
                  type="button"
                  className="button"
                  disabled={wrong > 0}
                  onClick={async () => {
                    if (
                      await run(
                        "listings-import",
                        rows.map((r) => r.listing),
                      )
                    )
                      setRows([]);
                  }}
                >
                  Create {rows.length} drafts
                </button>
                <button
                  type="button"
                  className="button secondary"
                  onClick={() => setRows([])}
                >
                  Cancel
                </button>
              </div>
            </>
          )}
        </>
      )}
    </section>
  );
}

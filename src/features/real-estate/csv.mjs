import { parseCsv } from "../../lib/csv.mjs";
export function parsePropertyCsv(input) {
  const rows = parseCsv(input, {
    maxRows: 200,
    tooMany: "Import at most 200 properties at a time.",
  }).map((r) => r.cells);
  if (rows.length < 2)
    throw new Error("CSV must contain a header and at least one property.");
  const headers = rows[0].map((c) => c.trim().toLowerCase());
  const required = [
    "address",
    "region",
    "postal_code",
    "lot_acres",
    "zoning",
    "utilities",
    "road_access",
    "asking_price",
    "listing_status",
  ];
  if (
    headers.length !== required.length ||
    new Set(headers).size !== headers.length ||
    required.some((h) => !headers.includes(h))
  )
    throw new Error(
      "Use the columns in the sample CSV, with no duplicate or extra columns.",
    );
  return rows.slice(1).map((r, i) => {
    if (r.length !== headers.length)
      throw new Error(
        "CSV record " + (i + 2) + " has the wrong number of fields.",
      );
    return Object.fromEntries(headers.map((h, j) => [h, r[j].trim()]));
  });
}

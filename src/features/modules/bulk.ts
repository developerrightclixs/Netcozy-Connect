import { parseCsv } from "../../lib/csv.mjs";
import { listingSchema, type Module } from "./domain.ts";
import { specs, type Spec } from "./specs.ts";
export const MAX_BULK = 100;
type Column = { key: string; label: string; help: string };
const currencies = ["USD", "PKR", "EUR", "GBP"];
const factHelp = (s: Spec) =>
  s.options
    ? s.options.join(" or ")
    : s.type === "number"
      ? `a ${s.step ? "" : "whole "}number from ${s.min} to ${s.max}`
      : "text";
export const bulkColumns = (kind: Module): Column[] => [
  { key: "title", label: "Listing title", help: "3 to 140 characters" },
  { key: "region", label: "Listing region", help: "2 to 100 characters" },
  {
    key: "description",
    label: "Listing description",
    help: "10 to 2000 characters",
  },
  ...specs[kind].map((s) => ({
    key: s.key,
    label: s.label,
    help: factHelp(s),
  })),
  {
    key: "price",
    label: "Price",
    help: "a number such as 250000, or empty for price on request",
  },
  { key: "currency", label: "Currency", help: currencies.join(", ") },
];
const examples: Partial<Record<Module, string[]>> = {
  YACHT: ["24.5", "2018", "10", "SALE", "850000"],
  AVIATION: ["Cessna", "Citation", "2012", "8", "3200", "SALE", "2500000"],
  VEHICLE: ["Toyota", "Corolla", "2021", "42000", "Petrol", "DEALER", "18500"],
  PROPERTY: ["SALE", "HOUSE", "3", "180", "420000"],
};
const exampleTitle = "EXAMPLE - delete this row";
// The mark at the start makes Excel read accents and other scripts correctly.
export const bulkTemplate = (kind: Module) =>
  "\uFEFF" +
  [
    bulkColumns(kind).map((c) => c.key),
    [
      exampleTitle,
      "Miami Florida",
      "Describe the listing in one or two sentences.",
      ...examples[kind]!,
      "USD",
    ],
  ]
    .map((row) => row.join(",") + "\r\n")
    .join("");
// Excel saves "CSV UTF-8" or, with the plain CSV option, the older Windows set.
export function decodeCsv(bytes: Uint8Array) {
  if (bytes[0] === 0x50 && bytes[1] === 0x4b)
    throw new Error(
      "This is an Excel file. In Excel choose Save As, then CSV UTF-8, and choose that file here.",
    );
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}
export type BulkRow = {
  line: number;
  title: string;
  region: string;
  price: string;
  problems: string[];
  listing: unknown;
};
export function readListings(kind: Module, text: string): BulkRow[] {
  const heading = text.replace(/^\uFEFF/, "").split(/\r?\n/, 1)[0],
    delimiter = [",", ";", "\t"].find((d) => heading.includes(d)) ?? ",";
  const [first, ...rows] = parseCsv(text, {
    delimiter,
    maxRows: MAX_BULK,
    tooMany: `Add at most ${MAX_BULK} listings at a time.`,
  });
  const headers = (first?.cells ?? []).map((h) =>
    h.trim().toLowerCase().replace(/\s+/g, "_"),
  );
  while (headers.at(-1) === "") headers.pop();
  const columns = bulkColumns(kind),
    missing = columns.filter((c) => !headers.includes(c.key)),
    unknown = headers.filter((h) => !columns.some((c) => c.key === h));
  if (missing.length)
    throw new Error(
      `These columns are missing: ${missing.map((c) => c.key).join(", ")}. Check that you chose the right category and kept the first row of the sample file.`,
    );
  if (unknown.length || new Set(headers).size !== headers.length)
    throw new Error(
      unknown.length
        ? "Remove these columns: " +
            unknown.map((h) => h || "(no name)").join(", ")
        : "A column appears twice.",
    );
  if (!rows.length) throw new Error("The file has no listings in it.");
  // Where ; separates the columns, a comma usually means a decimal, so 1,500
  // is unclear and is refused instead of guessed.
  const number = (value: string) =>
    /^\d+(\.\d+)?$/.test(value)
      ? Number(value)
      : delimiter === "," && /^\d{1,3}(,\d{3})+(\.\d+)?$/.test(value)
        ? Number(value.replaceAll(",", ""))
        : NaN;
  return rows.map(({ line, cells }) => {
    const problems: string[] = [];
    if (cells.slice(headers.length).some((c) => c.trim()))
      problems.push("This row has more values than there are columns.");
    const get = (key: string) => (cells[headers.indexOf(key)] ?? "").trim();
    const facts = Object.fromEntries(
      specs[kind].map((s) => [
        s.key,
        s.type === "number"
          ? number(get(s.key))
          : s.options
            ? get(s.key).toUpperCase()
            : get(s.key),
      ]),
    );
    const price = get("price"),
      amount = Math.round(number(price) * 100);
    const listing = {
      module: kind,
      title: get("title"),
      region: get("region"),
      summary: get("description"),
      facts,
      price_minor: price === "" ? null : amount,
      currency: get("currency").toUpperCase() || "USD",
      is_demo: false,
      agent_id: null,
    };
    if (listing.title.toUpperCase().startsWith("EXAMPLE - DELETE"))
      problems.push("This is the example. Delete this row.");
    else {
      const names: Record<string, string> = {
        summary: "description",
        price_minor: "price",
      };
      const bad = new Set<string>();
      // Facts are only checked once the rest is right, so check them apart too.
      for (const input of [
        listing,
        {
          ...listing,
          title: "Title",
          region: "Region",
          summary: "A description",
          price_minor: null,
          currency: "USD",
        },
      ]) {
        const result = listingSchema.safeParse(input);
        for (const issue of result.error?.issues ?? []) {
          const [top, fact] = issue.path;
          bad.add(String(top === "facts" ? fact : (names[String(top)] ?? top)));
        }
      }
      for (const c of columns)
        if (bad.has(c.key)) problems.push(`${c.key} must be ${c.help}.`);
      if (bad.size && !problems.length) problems.push("Check this row.");
    }
    return {
      line,
      title: listing.title,
      region: listing.region,
      price:
        price && !Number.isNaN(amount)
          ? (amount / 100).toLocaleString("en") + " " + listing.currency
          : price || "On request",
      problems,
      listing,
    };
  });
}

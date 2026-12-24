// RFC 4180 CSV parser with limits. Every value is returned as text, together
// with the row number a spreadsheet shows for it. Empty rows are left out.
/**
 * @param {string} input
 * @param {{ maxRows: number, tooMany: string, delimiter?: string }} options
 * @returns {{ line: number, cells: string[] }[]}
 */
export function parseCsv(input, { maxRows, tooMany, delimiter = "," }) {
  if (typeof input !== "string" || input.length > 256000)
    throw new Error("CSV must be at most 256 KB.");
  const text = input.replace(/^\uFEFF/, "");
  const rows = [];
  let cell = "",
    row = [],
    line = 0,
    quoted = false,
    closed = false;
  const pushRow = () => {
    row.push(cell);
    line++;
    if (row.some((c) => c.trim())) rows.push({ line, cells: row });
    cell = "";
    row = [];
    closed = false;
    if (rows.length > maxRows + 1) throw new Error(tooMany);
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          quoted = false;
          closed = true;
        }
      } else cell += c;
      continue;
    }
    if (c === delimiter) {
      row.push(cell);
      cell = "";
      closed = false;
      continue;
    }
    if (c === "\r" || c === "\n") {
      pushRow();
      if (c === "\r" && text[i + 1] === "\n") i++;
      continue;
    }
    if (closed) {
      if (c === " " || c === "\t") continue;
      throw new Error("Unexpected text after a quoted CSV field.");
    }
    if (c === '"') {
      if (cell !== "") throw new Error("Quote must start a CSV field.");
      quoted = true;
      continue;
    }
    cell += c;
  }
  if (quoted) throw new Error("A quoted CSV field was not closed.");
  if (cell || row.length || closed) pushRow();
  return rows;
}

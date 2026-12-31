import { z } from "zod";
export const MAX_RECIPIENTS = 100;
const address = z.string().trim().toLowerCase().pipe(z.email());
/**
 * Reads addresses the way an email "To" box does: separated by commas,
 * semicolons, spaces or new lines, with or without a name, for example
 * "Doe, Jane" <jane@example.org>.
 * @param {string} text
 * @returns {{ people: { name: string, email: string }[], invalid: string[], repeated: number }}
 */
export function recipients(text) {
  /** @type {Map<string, { name: string, email: string }>} */
  const people = new Map();
  /** @type {string[]} */
  const invalid = [];
  let repeated = 0;
  const parts = (text.match(/(?:"[^"\r\n]*"|<[^>\r\n]*>|[^,;\r\n])+/g) ?? [])
    .map((part) => part.trim())
    .filter(Boolean)
    .flatMap((part) => {
      const words = part.split(/\s+/);
      return words.every((word) => /^[^<>"]+@[^<>"]+$/.test(word))
        ? words
        : [part];
    });
  for (const part of parts) {
    const named = /^([^<>]*)<([^<>]*)>$/.exec(part);
    const email = address.safeParse(named ? named[2] : part);
    if (!email.success) invalid.push(part);
    else if (people.has(email.data)) repeated++;
    else
      people.set(email.data, {
        name: (
          named?.[1].replaceAll('"', "").trim() || email.data.split("@")[0]
        ).slice(0, 200),
        email: email.data,
      });
  }
  return { people: [...people.values()], invalid, repeated };
}

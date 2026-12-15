import { z } from "zod";
const groups = [
  ["Real estate", /real estate|property|immobilien|realtor/i],
  ["Healthcare", /health|medical|nurs|clinic|pflege|arzt/i],
  ["Finance", /financ|bank|accountant|versicherung/i],
  ["Entertainment & media", /music|film|media|entertainment|event/i],
  [
    "Engineering & construction",
    /construction|civil engineer|architect|bauleiter/i,
  ],
  ["Hospitality", /hotel|hospitality|tourism|restaurant/i],
  ["Education", /teach|school|education|lehrer/i],
  ["Sales & marketing", /sales|marketing|vertrieb/i],
  ["Aviation & maritime", /aviation|maritime|aircraft|yacht/i],
  ["Logistics", /logistic|transport|supply chain/i],
  ["Retail", /retail|e-?commerce|einzelhandel/i],
  ["Technology", /software|developer|data|cloud|\bIT\b|entwickler|tech/i],
];
export function industry(text) {
  return (
    groups.find(
      ([, pattern]) => pattern instanceof RegExp && pattern.test(text),
    )?.[0] ?? "Other"
  );
}
const label = z.string().trim().min(1).max(200);
export function employer(row) {
  const parsed = z
    .object({
      company_name: label,
      title: label,
      url: z.url({
        protocol: /^https$/,
        hostname: /^(www\.)?arbeitnow\.(com|co\.uk|fr|ch|nl)$/,
      }),
    })
    .safeParse(row);
  if (!parsed.success) return null;
  const { company_name: name, title, url } = parsed.data;
  return {
    source: "Arbeitnow",
    external_id: name.toLowerCase().replace(/\s+/g, " "),
    name,
    industry: industry(name + " " + title),
    kind: "Employer",
    link: url,
  };
}
export const manualContact = z
  .object({
    name: label,
    email: z.string().trim().toLowerCase().pipe(z.email()),
    industry: label,
    kind: z.enum(["Employer", "Recruiter", "Job seeker"]),
    approved: z.literal(true),
  })
  .transform(({ name, email, industry, kind }) => ({
    source: "Manual",
    external_id: email,
    name,
    email,
    industry,
    kind,
  }));
export function contact(row) {
  const parsed = z
    .object({
      id: z.string().regex(/^rec\w+$/),
      fields: z.object({
        Name: label,
        Email: z.string().trim().toLowerCase().pipe(z.email()),
        Industry: label,
        Role: z.enum(["Employer", "Recruiter", "Job seeker"]),
        Invite: z.literal(true),
      }),
    })
    .safeParse(row);
  if (!parsed.success) return null;
  const { id, fields: f } = parsed.data;
  return {
    source: "Airtable",
    external_id: id,
    name: f.Name,
    email: f.Email,
    industry: f.Industry,
    kind: f.Role,
  };
}

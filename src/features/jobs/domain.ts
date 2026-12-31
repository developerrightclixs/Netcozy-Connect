import { z } from "zod";
export const jobFieldTypes = {
  TEXT: "Short text",
  LONG_TEXT: "Long text",
  NUMBER: "Number",
  DATE: "Date",
  LINK: "Web link",
  YES_NO: "Yes or no",
  CHOICE: "Choose from a list",
} as const;
export type JobFieldType = keyof typeof jobFieldTypes;
export const MAX_JOB_FIELDS = 15;
// Two files and the form must fit in one request (Vercel accepts 4.5 MB).
export const MAX_JOB_FILE_BYTES = 2097152;
export const MAX_APPLY_BYTES = 2 * MAX_JOB_FILE_BYTES + 200000;
export const jobFileBucket = "netcozy-job-applications";
export const jobFileAccept = ".pdf,.docx,.png,.jpg,.jpeg";
const text = (max: number, min = 0) => z.string().trim().min(min).max(max);
export const jobFieldsSchema = z
  .array(
    z
      .object({
        id: z.string().regex(/^[a-z0-9-]{1,40}$/),
        label: text(120, 2),
        type: z.enum(Object.keys(jobFieldTypes) as [JobFieldType]),
        required: z.boolean(),
        options: z.array(text(80, 1)).max(20),
      })
      .strict()
      .refine(
        (f) => (f.type === "CHOICE" ? f.options.length > 1 : !f.options.length),
        "Give a list field 2 to 20 options.",
      ),
  )
  .max(MAX_JOB_FIELDS)
  .refine(
    (all) => new Set(all.map((f) => f.id)).size === all.length,
    "Custom fields must be unique.",
  );
export type JobField = z.infer<typeof jobFieldsSchema>[number];
export type PublicJob = {
  id: string;
  title: string;
  region: string;
  summary: string;
  facts: {
    kind: string;
    skills: string[];
    remote: boolean;
    engagement: string;
  };
  price_minor: number;
  currency: string;
  revision: number;
  updated_at: string;
  fields: JobField[];
};
export const jobKinds: Record<string, string> = {
  JOB: "Job",
  TESTER: "Tester",
  COMMISSION: "Commission",
};
function webLink(value: string) {
  const link = /^[a-z][a-z0-9+.-]*:/i.test(value) ? value : "https://" + value;
  try {
    const url = new URL(link);
    return ["https:", "http:"].includes(url.protocol) &&
      url.hostname.includes(".") &&
      !url.username &&
      !url.password &&
      url.href.length <= 300
      ? url
      : null;
  } catch {
    return null;
  }
}
const link = (message: string) =>
  text(300, 1).transform((value, ctx) => {
    const url = webLink(value);
    if (url) return url.href;
    ctx.addIssue({ code: "custom", message });
    return z.NEVER;
  });
export const applicantSchema = z.object({
  full_name: text(100, 2),
  email: z.email("Enter a valid email address.").max(254),
  phone: text(30)
    .regex(/^\+?[0-9 ().-]+$/, "Enter a valid telephone number.")
    .refine(
      (v) => v.replace(/\D/g, "").length >= 7,
      "Enter a valid telephone number.",
    ),
  linkedin_url: text(300, 1).transform((value, ctx) => {
    const url = webLink(value);
    if (
      url &&
      /^([a-z0-9-]+\.)?linkedin\.com$/.test(url.hostname) &&
      url.pathname.length > 1
    ) {
      url.protocol = "https:";
      return url.href;
    }
    ctx.addIssue({
      code: "custom",
      message: "Enter the link to your LinkedIn profile.",
    });
    return z.NEVER;
  }),
  social_url: link("Enter the full link to your social profile."),
});
export type Answer = { label: string; type: JobFieldType; value: string };
// Checks one answer per custom field. Empty optional answers are left out.
export function readAnswers(
  fields: JobField[],
  read: (id: string) => string,
): Answer[] {
  const answers: Answer[] = [];
  for (const f of fields) {
    let value = read(f.id).trim();
    const stop = (message: string) => {
      throw new z.ZodError([{ code: "custom", path: [f.label], message }]);
    };
    if (!value) {
      if (f.required) stop("This field is required.");
      continue;
    }
    if (value.length > (f.type === "LONG_TEXT" ? 2000 : 300))
      stop("This answer is too long.");
    if (f.type === "NUMBER" && !/^-?\d{1,15}(\.\d{1,6})?$/.test(value))
      stop("Enter a number.");
    if (f.type === "DATE" && !z.iso.date().safeParse(value).success)
      stop("Enter a date.");
    if (f.type === "YES_NO" && !["Yes", "No"].includes(value))
      stop("Choose yes or no.");
    if (f.type === "CHOICE" && !f.options.includes(value))
      stop("Choose one of the options.");
    if (f.type === "LINK") {
      const url = webLink(value);
      if (!url) stop("Enter a web link.");
      else value = url.href;
    }
    answers.push({ label: f.label, type: f.type, value });
  }
  return answers;
}
const fileTypes = [
  {
    mime: "application/pdf",
    ext: "pdf",
    start: [0x25, 0x50, 0x44, 0x46, 0x2d],
  },
  {
    mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ext: "docx",
    start: [0x50, 0x4b, 3, 4],
  },
  { mime: "image/png", ext: "png", start: [137, 80, 78, 71, 13, 10, 26, 10] },
  { mime: "image/jpeg", ext: "jpg", start: [0xff, 0xd8, 0xff] },
];
// The type comes from the contents of the file, never from its name.
export function readJobFile(bytes: Uint8Array, name: string) {
  if (!bytes.length || bytes.length > MAX_JOB_FILE_BYTES) return null;
  const type = fileTypes.find((t) => t.start.every((b, i) => bytes[i] === b));
  if (!type) return null;
  // A Word file is a zip archive that lists its parts by name.
  if (type.ext === "docx") {
    const parts = new TextDecoder("latin1").decode(bytes);
    if (!parts.includes("word/") || parts.includes("vbaProject")) return null;
  }
  const base =
    name
      .replace(/\.[^.]*$/, "")
      .replace(/[^\p{L}\p{M}\p{N} ._()-]/gu, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 100) || "file";
  return { mime: type.mime, name: base + "." + type.ext };
}
export const applicantStatuses = {
  NEW: "New",
  REVIEWING: "Reviewing",
  SHORTLISTED: "Shortlisted",
  INTERVIEW: "Interview",
  OFFERED: "Offer made",
  HIRED: "Hired",
  REJECTED: "Rejected",
} as const;
export type ApplicantStatus = keyof typeof applicantStatuses;
const status = z.enum(Object.keys(applicantStatuses) as [ApplicantStatus]);
export const applicantQuerySchema = z.object({
  listing_id: z.uuid().optional(),
  status: status.optional(),
  search: text(100).optional(),
  page: z.coerce.number().int().min(0).max(10000).default(0),
});
export const applicantActionSchema = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("update"),
      id: z.uuid(),
      status,
      note: text(2000),
    })
    .strict(),
  z.object({ action: z.literal("delete"), id: z.uuid() }).strict(),
]);
export type Applicant = {
  id: string;
  listing_id: string;
  job_title: string;
  status: ApplicantStatus;
  full_name: string;
  email: string;
  phone: string;
  linkedin_url: string;
  social_url: string;
  answers: Answer[];
  cv_name: string;
  document_name: string;
  created_at: string;
  earlier: number;
  events: {
    id: number;
    status: ApplicantStatus | null;
    note: string | null;
    created_at: string;
  }[];
};
export type ApplicantList = {
  total: number;
  counts: Partial<Record<ApplicantStatus, number>>;
  jobs: { id: string; title: string; total: number }[];
  rows: Applicant[];
};

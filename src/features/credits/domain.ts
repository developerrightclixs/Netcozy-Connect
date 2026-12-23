import { z } from "zod";
export const linkCategories = [
  "TICKETS",
  "TRAVEL",
  "REAL_ESTATE",
  "OTHER",
] as const;
export const referralCode = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-F0-9]{12}$/);
const count = (min: number) => z.number().int().min(min).max(100000);
const partnerUrl = z
  .string()
  .trim()
  .max(500)
  .transform((value, ctx) => {
    try {
      const url = new URL(value);
      if (url.protocol === "https:" && !url.username && !url.password)
        return url.href;
    } catch {}
    ctx.addIssue({ code: "custom", message: "Enter a full https:// link." });
    return z.NEVER;
  });
export const creditAction = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("spend"),
    feature: z.string().max(50),
    credits: z.number().int().min(1).max(1000),
  }),
  z.object({
    action: z.literal("link-add"),
    listing_id: z.uuid(),
    title: z.string().trim().min(3).max(100),
    category: z.enum(linkCategories),
    url: partnerUrl,
  }),
  z.object({ action: z.literal("link-remove"), id: z.uuid() }),
  z.object({
    action: z.literal("admin"),
    change: z.discriminatedUnion("action", [
      z.object({
        action: z.literal("reward"),
        referral_credits: z.number().int().min(0).max(10000),
      }),
      z.object({
        action: z.literal("feature"),
        id: z.string().max(50),
        free_per_day: count(0),
        extra_per_credit: count(1),
      }),
      z.object({
        action: z.literal("review"),
        id: z.uuid(),
        status: z.enum(["APPROVED", "REJECTED"]),
      }),
    ]),
  }),
]);
export type CreditAction = z.input<typeof creditAction>;
export type CreditOverview = {
  code: string;
  balance: number;
  referral_credits: number;
  joined: number;
  completed: number;
  history: { id: number; amount: number; detail: string; created_at: string }[];
  features: {
    id: string;
    label: string;
    free_per_day: number;
    extra_per_credit: number;
    used: number;
    extra: number;
  }[];
  listings: { id: string; title: string }[];
  links: {
    id: string;
    title: string;
    url: string;
    category: string;
    status: string;
    listing: string;
    clicks: number;
    people: number;
  }[];
};
export type CreditAdminData = {
  referral_credits: number;
  features: {
    id: string;
    label: string;
    free_per_day: number;
    extra_per_credit: number;
  }[];
  referrals: {
    id: string;
    referrer: string;
    referred: string;
    created_at: string;
    rewarded_at: string | null;
    purpose?: string | null;
  }[];
  links: {
    id: string;
    title: string;
    url: string;
    category: string;
    status: string;
    owner: string;
    listing: string;
    clicks: number;
  }[];
  clicks: {
    id: number;
    title: string;
    person: string | null;
    created_at: string;
  }[];
};
export type ListingLink = {
  id: string;
  title: string;
  category: string;
  site: string;
};

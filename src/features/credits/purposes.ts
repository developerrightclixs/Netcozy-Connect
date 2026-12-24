import type { industries, intents } from "@/features/core/domain";
type Intent = (typeof intents)[number];
type Purpose = {
  label: string;
  industry: (typeof industries)[number];
  intent: Intent;
  target_intent: Intent;
  goal: string;
  path: string;
};
// What a referral link can be for: how it fills in a new member's first goal,
// and the page they reach after onboarding. Keys match migration 0016.
export const purposes: Record<string, Purpose> = {
  yachts: {
    label: "Buying a yacht or boat",
    industry: "yachts-aviation",
    intent: "buy",
    target_intent: "sell",
    goal: "Find a yacht or boat",
    path: "/marketplace?category=YACHT",
  },
  "sell-yachts": {
    label: "Selling a yacht or boat",
    industry: "yachts-aviation",
    intent: "sell",
    target_intent: "buy",
    goal: "Sell a yacht or boat",
    path: "/marketplace?category=YACHT&tab=listings",
  },
  aircraft: {
    label: "Buying an aircraft",
    industry: "yachts-aviation",
    intent: "buy",
    target_intent: "sell",
    goal: "Find an aircraft",
    path: "/marketplace?category=AVIATION",
  },
  "sell-aircraft": {
    label: "Selling an aircraft",
    industry: "yachts-aviation",
    intent: "sell",
    target_intent: "buy",
    goal: "Sell an aircraft",
    path: "/marketplace?category=AVIATION&tab=listings",
  },
  vehicles: {
    label: "Buying a vehicle",
    industry: "vehicles",
    intent: "buy",
    target_intent: "sell",
    goal: "Find a vehicle",
    path: "/marketplace?category=VEHICLE",
  },
  "sell-vehicles": {
    label: "Selling a vehicle",
    industry: "vehicles",
    intent: "sell",
    target_intent: "buy",
    goal: "Sell a vehicle",
    path: "/marketplace?category=VEHICLE&tab=listings",
  },
  "real-estate": {
    label: "Buying real estate",
    industry: "real-estate",
    intent: "buy",
    target_intent: "sell",
    goal: "Find a property",
    path: "/marketplace?category=PROPERTY",
  },
  "sell-real-estate": {
    label: "Selling real estate",
    industry: "real-estate",
    intent: "sell",
    target_intent: "buy",
    goal: "Sell a property",
    path: "/marketplace?category=PROPERTY&tab=listings",
  },
  events: {
    label: "Events & tickets",
    industry: "events",
    intent: "attend",
    target_intent: "organize",
    goal: "Find events to attend",
    path: "/events",
  },
  jobs: {
    label: "Jobs",
    industry: "talent",
    intent: "work",
    target_intent: "hire",
    goal: "Find work",
    path: "/talent",
  },
};
export function purposeKey(value: unknown) {
  return typeof value === "string" && Object.hasOwn(purposes, value)
    ? value
    : undefined;
}

import type { Module } from "./domain.ts";
// The fields of each kind of listing, for the form and the file import.
export type Spec = {
  key: string;
  label: string;
  type?: "number" | "checkbox" | "datetime-local";
  options?: string[];
  min?: number;
  max?: number;
  step?: string;
};
export const specs: Record<Module, Spec[]> = {
  TALENT: [
    {
      key: "kind",
      label: "Opportunity kind",
      options: ["JOB", "TESTER", "COMMISSION"],
    },
    { key: "skills", label: "Required skills (comma separated)" },
    { key: "remote", label: "Remote opportunity", type: "checkbox" },
    { key: "engagement", label: "Engagement / compensation terms" },
  ],
  YACHT: [
    {
      key: "length_m",
      label: "Length (metres)",
      type: "number",
      min: 1,
      max: 300,
      step: "0.01",
    },
    { key: "year", label: "Build year", type: "number", min: 1900, max: 2100 },
    {
      key: "guests",
      label: "Guest capacity",
      type: "number",
      min: 1,
      max: 1000,
    },
    { key: "offer", label: "Offer type", options: ["SALE", "CHARTER"] },
  ],
  AVIATION: [
    { key: "make", label: "Manufacturer" },
    { key: "model", label: "Aircraft model" },
    { key: "year", label: "Build year", type: "number", min: 1900, max: 2100 },
    {
      key: "seats",
      label: "Passenger seats",
      type: "number",
      min: 1,
      max: 1000,
    },
    {
      key: "hours",
      label: "Airframe hours",
      type: "number",
      min: 0,
      max: 1000000,
      step: "0.1",
    },
    { key: "offer", label: "Offer type", options: ["SALE", "CHARTER"] },
  ],
  VEHICLE: [
    { key: "make", label: "Vehicle make" },
    { key: "model", label: "Vehicle model" },
    { key: "year", label: "Model year", type: "number", min: 1900, max: 2100 },
    {
      key: "mileage_km",
      label: "Mileage (km)",
      type: "number",
      min: 0,
      max: 10000000,
      step: "0.1",
    },
    { key: "fuel", label: "Fuel / power type" },
    { key: "seller_type", label: "Seller type", options: ["DEALER", "BROKER"] },
  ],
  PROPERTY: [
    { key: "offer", label: "For sale or rent", options: ["SALE", "RENT"] },
    {
      key: "property_type",
      label: "Property type",
      options: ["HOUSE", "APARTMENT", "LAND", "COMMERCIAL"],
    },
    {
      key: "bedrooms",
      label: "Bedrooms (0 if none)",
      type: "number",
      min: 0,
      max: 100,
    },
    {
      key: "area_sqm",
      label: "Size (square metres)",
      type: "number",
      min: 1,
      max: 100000000,
      step: "0.01",
    },
  ],
  EVENT: [
    {
      key: "starts_at",
      label: "Event starts (your local time)",
      type: "datetime-local",
    },
    {
      key: "ends_at",
      label: "Event ends (your local time)",
      type: "datetime-local",
    },
    {
      key: "closes_at",
      label: "Registration closes (your local time)",
      type: "datetime-local",
    },
    { key: "venue", label: "Venue" },
    {
      key: "capacity",
      label: "Total ticket capacity",
      type: "number",
      min: 1,
      max: 10000,
    },
  ],
};

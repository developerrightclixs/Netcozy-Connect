export const periods = [7, 30, 90] as const;
export type SeriesKey =
  "signups" | "signins" | "listings" | "responses" | "visits" | "referrals";
export type Analytics = {
  start: string;
  signins_since: string | null;
  totals: {
    members?: number;
    onboarded?: number;
    published: number;
    joined: number;
    completed: number;
  };
  series: Partial<Record<SeriesKey, { daily: number[]; previous: number }>>;
  listings: {
    id: string;
    title: string;
    module: string;
    status: string;
    owner: string | null;
    responses: number;
    visits: number;
  }[];
  purposes: { purpose: string | null; people: number; completed: number }[];
  referrers:
    { id: string; name: string; people: number; completed: number }[] | null;
};
// Days arrive as UTC dates, so they are shown in UTC to avoid slipping a day.
export function dayLabel(start: string, offset: number) {
  const day = new Date(start + "T00:00:00Z");
  day.setUTCDate(day.getUTCDate() + offset);
  return day.toLocaleDateString("en", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}
// A round number at or above the highest day, for the top of the chart.
export function axisTop(values: number[]) {
  const most = Math.max(...values, 0);
  if (most <= 4) return 4;
  const size = 10 ** Math.floor(Math.log10(most));
  return [1, 2, 5, 10].map((n) => n * size).find((n) => n >= most)!;
}

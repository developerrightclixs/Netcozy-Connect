import "server-only";
import type { Supabase } from "@/lib/supabase/server";
import { supabaseConfig } from "@/lib/env.mjs";
import type { Photo } from "./domain";
export const photoBucket = "netcozy-listing-photos";
// Links to the photos of these listings, valid for one hour. Photos are extra:
// a problem here must not stop the listings themselves from loading.
export async function listingPhotos(client: Supabase, listings: string[]) {
  const result: Record<string, Photo[]> = {};
  if (!listings.length) return result;
  try {
    const rows = await client.rpc<
      { id: string; listing_id: string; object_key: string }[]
    >("market_photo_list", { listings: [...new Set(listings)] });
    if (!rows.length) return result;
    const signed = await client.request<
      { path: string; signedURL: string | null }[]
    >("/storage/v1/object/sign/" + photoBucket, "POST", {
      expiresIn: 3600,
      paths: rows.map((r) => r.object_key),
    });
    const links = new Map(signed.map((s) => [s.path, s.signedURL]));
    for (const row of rows) {
      const link = links.get(row.object_key);
      if (link?.startsWith("/object/sign/" + photoBucket + "/"))
        (result[row.listing_id] ??= []).push({
          id: row.id,
          url: supabaseConfig().url + "/storage/v1" + link,
        });
    }
  } catch {
    console.error(JSON.stringify({ event: "listing_photos_unavailable" }));
  }
  return result;
}

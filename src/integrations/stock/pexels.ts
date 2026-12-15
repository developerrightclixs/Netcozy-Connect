import "server-only";
import { z } from "zod";
import { ServiceError } from "@/lib/supabase/server";
import { MAX_EVIDENCE_BYTES } from "@/features/real-estate/evidence.mjs";

const photoId = z.coerce.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const photo = z.object({
  id: photoId,
  url: z.string().max(350),
  photographer: z.string(),
  alt: z.string().nullish(),
  src: z.object({ medium: z.string(), large: z.string() }),
});
const video = z.object({
  id: photoId,
  url: z.string(),
  image: z.string(),
  user: z.object({ name: z.string() }),
});

function pexelsUrl(value: string, host: string) {
  const url = URL.parse(value);
  if (!url || url.origin !== "https://" + host || url.username || url.password)
    throw new ServiceError(502, "Unexpected Pexels media URL.");
  return url.href;
}

async function request(path: string) {
  const key = process.env.PEXELS_API_KEY?.trim();
  if (!key) throw new ServiceError(503, "Pexels stock search is unavailable.");
  const response = await fetch("https://api.pexels.com" + path, {
    headers: { Authorization: key },
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  }).catch(() => null);
  if (response?.status === 429)
    throw new ServiceError(
      429,
      "Pexels request limit reached. Try again later.",
    );
  if (!response?.ok) throw new ServiceError(502, "Pexels is unavailable.");
  return response.json();
}

export async function searchStock(query: string, kind: "photo" | "video") {
  const params = new URLSearchParams({ query, per_page: "12" });
  if (kind === "video") {
    const results = z
      .object({ videos: z.array(video) })
      .parse(await request("/videos/search?" + params));
    return results.videos.map((item) => ({
      id: item.id,
      title: "Stock video",
      creator: item.user.name,
      source: pexelsUrl(item.url, "www.pexels.com"),
      preview: pexelsUrl(item.image, "images.pexels.com"),
    }));
  }
  const results = z
    .object({ photos: z.array(photo) })
    .parse(await request("/v1/search?" + params));
  return results.photos.map((item) => ({
    id: item.id,
    title: item.alt?.trim() || "Stock photo",
    creator: item.photographer,
    source: pexelsUrl(item.url, "www.pexels.com"),
    preview: pexelsUrl(item.src.medium, "images.pexels.com"),
  }));
}

export async function downloadStockPhoto(id: unknown) {
  const requestedId = photoId.parse(id);
  const item = photo.parse(await request("/v1/photos/" + requestedId));
  if (item.id !== requestedId)
    throw new ServiceError(502, "Pexels returned an unexpected photo.");
  const response = await fetch(pexelsUrl(item.src.large, "images.pexels.com"), {
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(10000),
  }).catch(() => null);
  const reader = response?.body?.getReader();
  if (
    !reader ||
    !response?.ok ||
    response.headers.get("content-type") !== "image/jpeg"
  ) {
    await reader?.cancel().catch(() => {});
    throw new ServiceError(502, "Pexels did not return a JPEG image.");
  }
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_EVIDENCE_BYTES) {
      await reader.cancel().catch(() => {});
      throw new ServiceError(
        413,
        "This stock photo exceeds the 2 MB library limit.",
      );
    }
    chunks.push(value);
  }
  return {
    label: (item.alt?.trim() || "Pexels photo " + item.id)
      .slice(0, 120)
      .padEnd(3, "."),
    rights_note:
      "Pexels photo by " +
      item.photographer.slice(0, 100) +
      " | " +
      pexelsUrl(item.url, "www.pexels.com"),
    file: new File([new Uint8Array(Buffer.concat(chunks))], "pexels.jpg", {
      type: "image/jpeg",
    }),
  };
}

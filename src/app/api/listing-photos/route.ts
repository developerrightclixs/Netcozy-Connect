import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  sameOrigin,
  ServiceError,
  session,
  setSession,
} from "@/lib/supabase/server";
import { MAX_PHOTO_BYTES } from "@/features/modules/domain";
import { photoBucket } from "@/features/modules/photos";
import { failure } from "@/features/real-estate/server-error";
export async function POST(request: NextRequest) {
  try {
    sameOrigin(request);
    if (Number(request.headers.get("content-length")) > MAX_PHOTO_BYTES + 10000)
      throw new ServiceError(413, "Each photo must be at most 2 MB.");
    const s = await session(request),
      form = await request.formData(),
      listing_id = z.uuid().parse(form.get("listing_id")),
      file = form.get("file");
    const bytes =
      file instanceof File
        ? new Uint8Array(await file.arrayBuffer())
        : new Uint8Array();
    if (
      bytes.length > MAX_PHOTO_BYTES ||
      ![0xff, 0xd8, 0xff].every((b, i) => bytes[i] === b)
    )
      throw new ServiceError(400, "Choose a JPEG photo of at most 2 MB.");
    const photo = await s.client.rpc<{ id: string; object_key: string }>(
      "market_photo",
      { input: { action: "register", listing_id, byte_size: bytes.length } },
    );
    try {
      await s.client.uploadPrivate(
        photoBucket,
        photo.object_key,
        bytes,
        "image/jpeg",
      );
      await s.client.rpc("market_photo", {
        input: { action: "complete", id: photo.id },
      });
    } catch {
      await s.client
        .rpc("market_photo", { input: { action: "remove", id: photo.id } })
        .catch(() => undefined);
      throw new ServiceError(
        503,
        "The photo could not be saved. Please try again.",
      );
    }
    const response = NextResponse.json({ ok: true });
    if (s.tokens) setSession(response, s.tokens);
    return response;
  } catch (e) {
    return failure(e);
  }
}

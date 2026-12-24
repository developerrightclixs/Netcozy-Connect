"use client";
import Image from "next/image";
import { useState } from "react";
import {
  MAX_PHOTO_BYTES,
  MAX_PHOTOS,
  type Listing,
  type Photo,
} from "@/features/modules/domain";
import type { ModuleRun } from "./module-workspace";
// Makes a phone photo small enough to send. Redrawing it also drops hidden
// details such as the place where it was taken.
async function shrink(file: File) {
  let source: ImageBitmap;
  try {
    source = await createImageBitmap(file);
  } catch {
    throw new Error(
      file.name + " could not be opened. Use a JPEG, PNG or WebP photo.",
    );
  }
  const scale = Math.min(1, 1600 / Math.max(source.width, source.height)),
    canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(source.width * scale));
  canvas.height = Math.max(1, Math.round(source.height * scale));
  const context = canvas.getContext("2d")!;
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  source.close();
  for (const quality of [0.82, 0.6, 0.4]) {
    const blob = await new Promise<Blob | null>((done) =>
      canvas.toBlob(done, "image/jpeg", quality),
    );
    if (blob && blob.size <= MAX_PHOTO_BYTES) return blob;
  }
  throw new Error(file.name + " is too large.");
}
async function sendPhoto(listing: string, photo: Blob) {
  const form = new FormData();
  form.set("listing_id", listing);
  form.set("file", photo, "photo.jpg");
  const r = await fetch("/api/listing-photos", { method: "POST", body: form });
  if (!r.ok) throw new Error((await r.json()).error);
}
// Photos for a listing that is not saved yet. They stay in the browser until
// the listing exists; the first one becomes the cover.
export type NewPhoto = { blob: Blob; url: string };
export async function sendNewPhotos(listing: string, photos: NewPhoto[]) {
  let sent = 0;
  try {
    for (const photo of photos) {
      await sendPhoto(listing, photo.blob);
      sent++;
    }
  } catch {
    throw new Error(
      `Your listing is saved as a draft, but only ${sent} of ${photos.length} photos were uploaded. Add the rest to it below.`,
    );
  }
}
export function PhotoPicker({
  photos,
  setPhotos,
  reading,
  setReading,
}: {
  photos: NewPhoto[];
  setPhotos: (photos: NewPhoto[]) => void;
  reading: boolean;
  setReading: (reading: boolean) => void;
}) {
  const [error, setError] = useState("");
  const room = MAX_PHOTOS - photos.length;
  async function add(files: File[]) {
    setError("");
    setReading(true);
    const added: NewPhoto[] = [];
    try {
      if (files.length > room)
        throw new Error("You can add " + room + " more photos.");
      for (const file of files) {
        const blob = await shrink(file);
        added.push({ blob, url: URL.createObjectURL(blob) });
      }
    } catch (e) {
      setError((e as Error).message);
    }
    setPhotos([...photos, ...added]);
    setReading(false);
  }
  return (
    <div className="photo-manager" aria-label="Photos of the new listing">
      <h4>
        Photos ({photos.length} of {MAX_PHOTOS})
      </h4>
      {photos.length > 0 && (
        <div className="photo-grid">
          {photos.map((p, i) => (
            <figure key={p.url}>
              <div>
                <Image
                  unoptimized
                  fill
                  src={p.url}
                  alt={"New photo " + (i + 1)}
                />
              </div>
              <figcaption>
                {i === 0 ? (
                  <span className="muted">Cover photo</span>
                ) : (
                  <button
                    type="button"
                    className="text-button"
                    disabled={reading}
                    onClick={() =>
                      setPhotos([p, ...photos.filter((x) => x !== p)])
                    }
                  >
                    Make cover
                  </button>
                )}
                <button
                  type="button"
                  className="text-button"
                  disabled={reading}
                  aria-label={"Remove new photo " + (i + 1)}
                  onClick={() => {
                    URL.revokeObjectURL(p.url);
                    setPhotos(photos.filter((x) => x !== p));
                  }}
                >
                  Remove
                </button>
              </figcaption>
            </figure>
          ))}
        </div>
      )}
      {error && (
        <div className="notice error" role="alert">
          {error}
        </div>
      )}
      {room > 0 && (
        <label>
          Photos (optional)
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple
            disabled={reading}
            onChange={(e) => {
              const files = [...(e.target.files ?? [])];
              e.target.value = "";
              if (files.length) void add(files);
            }}
          />
        </label>
      )}
      <p className="fine" role="status">
        {reading
          ? "Preparing photos…"
          : "Photos are uploaded when you save. Use only photos you are allowed to publish."}
      </p>
    </div>
  );
}
export function PhotoGallery({
  photos = [],
  title,
}: {
  photos?: Photo[];
  title: string;
}) {
  if (!photos.length) return null;
  return (
    <div className="photo-grid">
      {photos.map((p, i) => (
        <a key={p.id} href={p.url} target="_blank" rel="noopener noreferrer">
          <Image
            unoptimized
            fill
            src={p.url}
            alt={title + ", photo " + (i + 1) + " (opens full size)"}
          />
        </a>
      ))}
    </div>
  );
}
export function PhotoManager({
  listing: l,
  photos = [],
  run,
  refresh,
}: {
  listing: Listing;
  photos?: Photo[];
  run: ModuleRun;
  refresh: () => Promise<void>;
}) {
  const [progress, setProgress] = useState(""),
    [error, setError] = useState("");
  const room = MAX_PHOTOS - photos.length;
  async function upload(files: File[]) {
    setError("");
    let sent = 0;
    try {
      if (files.length > room)
        throw new Error("You can add " + room + " more to this listing.");
      for (const file of files) {
        setProgress(`Uploading photo ${sent + 1} of ${files.length}…`);
        await sendPhoto(l.id, await shrink(file));
        sent++;
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to connect.");
    }
    if (sent)
      await refresh().catch(() => setError("Reload to see your photos."));
    setProgress("");
  }
  return (
    <div className="photo-manager" aria-label={"Photos of " + l.title}>
      <h4>
        Photos ({photos.length} of {MAX_PHOTOS})
      </h4>
      {photos.length > 0 && (
        <div className="photo-grid">
          {photos.map((p, i) => (
            <figure key={p.id}>
              <div>
                <Image
                  unoptimized
                  fill
                  src={p.url}
                  alt={l.title + ", photo " + (i + 1)}
                />
              </div>
              <figcaption>
                {i === 0 ? (
                  <span className="muted">Cover photo</span>
                ) : (
                  <button
                    type="button"
                    className="text-button"
                    disabled={Boolean(progress)}
                    onClick={() =>
                      void run("photo", { action: "cover", id: p.id })
                    }
                  >
                    Make cover
                  </button>
                )}
                <button
                  type="button"
                  className="text-button"
                  disabled={Boolean(progress)}
                  aria-label={"Remove photo " + (i + 1)}
                  onClick={() =>
                    void run("photo", { action: "remove", id: p.id })
                  }
                >
                  Remove
                </button>
              </figcaption>
            </figure>
          ))}
        </div>
      )}
      {error && (
        <div className="notice error" role="alert">
          {error}
        </div>
      )}
      {room > 0 && (
        <label>
          Add photos
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple
            disabled={Boolean(progress)}
            onChange={(e) => {
              const files = [...(e.target.files ?? [])];
              e.target.value = "";
              if (files.length) void upload(files);
            }}
          />
        </label>
      )}
      <p className="fine" role="status">
        {progress ||
          (["DRAFT", "REJECTED"].includes(l.status)
            ? "Use only photos you are allowed to publish."
            : "Adding a photo turns this listing back into a draft. Submit it for review again to publish it.")}
      </p>
    </div>
  );
}

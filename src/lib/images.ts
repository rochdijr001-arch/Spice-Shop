// Product photos: shrunk in the browser, then stored in the public Supabase Storage
// bucket "product-images" (database/004_pos_speed.sql). Small files keep the till fast.
import { supabase } from "./supabase/client";

const BUCKET = "product-images";

/** Resizes a picture to at most `max` px on its longest side, as JPEG. */
export async function resizeImage(file: Blob, max = 480): Promise<Blob> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error("IMAGE_INVALID");
  }
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("IMAGE_INVALID");
  ctx.fillStyle = "#fff"; // transparent PNGs get a white background in JPEG
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("IMAGE_INVALID"))), "image/jpeg", 0.82),
  );
}

/** Uploads a picture under `folder/` and returns its public URL. */
export async function uploadImage(file: Blob, folder = "products", max = 480): Promise<string> {
  const blob = await resizeImage(file, max);
  const path = `${folder}/${crypto.randomUUID()}.jpg`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, blob, {
    contentType: "image/jpeg",
    cacheControl: "31536000",
    upsert: false,
  });
  if (error) throw error;
  return supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
}

/** Deletes a picture previously returned by uploadImage (best effort, never throws). */
export async function removeImage(url: string | null | undefined): Promise<void> {
  const marker = `/object/public/${BUCKET}/`;
  const i = url ? url.indexOf(marker) : -1;
  if (!url || i < 0) return;
  try {
    await supabase.storage.from(BUCKET).remove([decodeURIComponent(url.slice(i + marker.length))]);
  } catch {
    // An orphan file costs a few KB; never block the user for it.
  }
}

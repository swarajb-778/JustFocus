import type { SupabaseClient } from "@supabase/supabase-js";
import type { AllSettings, CustomUploadTheme } from "@/types";
import { justFocusDb } from "@/db/indexedDb";

const BUCKET = "custom-themes";

function readAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

/**
 * Settings only carry a small thumbnail of each uploaded wallpaper; the image
 * itself lives in IndexedDB. This copies the images between this device and the
 * account's private storage folder.
 */
export async function syncWallpapers(
  supabase: SupabaseClient,
  userId: string,
  base: AllSettings,
  merged: AllSettings
): Promise<void> {
  const wanted = merged.customBackgrounds.uploads;
  const wantedIds = new Set(wanted.map((upload) => upload.id));
  const removedIds = base.customBackgrounds.uploads
    .map((upload) => upload.id)
    .filter((id) => !wantedIds.has(id));
  if (wanted.length === 0 && removedIds.length === 0) return;

  const bucket = supabase.storage.from(BUCKET);
  const pathFor = (id: string) => `${userId}/${id}`;

  const { data, error } = await bucket.list(userId, { limit: 100 });
  if (error) throw error;
  const storedIds = new Set((data ?? []).map((file) => file.name));

  const syncOne = async (upload: CustomUploadTheme) => {
    const local = await justFocusDb.getCustomTheme(upload.id);
    if (local && !storedIds.has(upload.id)) {
      const blob = local.blob ?? (await (await fetch(local.dataUrl)).blob());
      const result = await bucket.upload(pathFor(upload.id), blob, {
        contentType: upload.mimeType,
        upsert: true,
      });
      if (result.error) throw result.error;
    } else if (!local && storedIds.has(upload.id)) {
      const result = await bucket.download(pathFor(upload.id));
      if (result.error) throw result.error;
      await justFocusDb.putCustomTheme({
        id: upload.id,
        name: upload.name,
        mimeType: upload.mimeType,
        blob: result.data,
        dataUrl: await readAsDataUrl(result.data),
        width: upload.width,
        height: upload.height,
        sizeBytes: result.data.size,
        createdAt: upload.createdAt,
      });
    }
  };
  for (const upload of wanted) await syncOne(upload);

  const obsolete = removedIds.filter((id) => storedIds.has(id));
  if (obsolete.length > 0) {
    const result = await bucket.remove(obsolete.map(pathFor));
    if (result.error) throw result.error;
  }
}

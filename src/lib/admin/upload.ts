/**
 * Browser -> Supabase Storage uploads for the admin artwork form.
 * RLS on storage.objects lets signed-in admins write to the public `artworks` bucket.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { STORAGE_BUCKET } from '@/lib/supabase/env';
import { artworkObjectKeys } from './storage';

export type StorageClient = Pick<SupabaseClient, 'storage'>;

export interface UploadInput {
  seriesSlug: string;
  artworkSlug: string;
  detail?: Blob | null;
  thumb?: Blob | null;
  blink?: Blob | null;
  /** Injected for tests. */
  now?: number;
}

export interface UploadResult {
  imageUrl?: string;
  thumbUrl?: string;
  blinkUrl?: string;
  /** Every key written by this call, for rollback if the save fails. */
  keys: string[];
}

const ONE_YEAR = String(60 * 60 * 24 * 365);

/** Uploads the given blobs; on any failure removes what was written and throws a readable error. */
export async function uploadArtworkImages(client: StorageClient, input: UploadInput): Promise<UploadResult> {
  const keys = artworkObjectKeys(input.seriesSlug, input.artworkSlug, input.now ?? Date.now());
  const bucket = client.storage.from(STORAGE_BUCKET);
  const jobs: { field: 'imageUrl' | 'thumbUrl' | 'blinkUrl'; key: string; blob: Blob }[] = [];
  if (input.detail) jobs.push({ field: 'imageUrl', key: keys.detail, blob: input.detail });
  if (input.thumb) jobs.push({ field: 'thumbUrl', key: keys.thumb, blob: input.thumb });
  if (input.blink) jobs.push({ field: 'blinkUrl', key: keys.blink, blob: input.blink });

  const result: UploadResult = { keys: [] };
  for (const job of jobs) {
    const { error } = await bucket.upload(job.key, job.blob, { contentType: 'image/webp', cacheControl: ONE_YEAR, upsert: false });
    if (error) {
      await removeObjects(client, result.keys);
      throw new Error(`Upload failed: ${error.message}`);
    }
    result.keys.push(job.key);
    result[job.field] = bucket.getPublicUrl(job.key).data.publicUrl;
  }
  return result;
}

/** Best-effort cleanup; never throws. */
export async function removeObjects(client: StorageClient, keys: string[]): Promise<void> {
  if (keys.length === 0) return;
  try {
    const { error } = await client.storage.from(STORAGE_BUCKET).remove(keys);
    if (error) console.warn('[admin] could not remove uploaded objects:', error.message);
  } catch (e) {
    console.warn('[admin] could not remove uploaded objects:', e instanceof Error ? e.message : e);
  }
}

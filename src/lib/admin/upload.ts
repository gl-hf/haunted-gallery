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

export const UPLOAD_MESSAGES = {
  auth: "Your session expired or this account can't upload. Sign in again.",
  tooLarge: 'This image is too large to upload.',
  type: "This file type can't be uploaded.",
  generic: 'Upload failed. Please try again.',
} as const;

/** Fields of a Supabase `StorageError` / `StorageApiError`; all optional so any thrown value can be passed. */
export interface StorageErrorLike {
  message?: unknown;
  status?: unknown;
  statusCode?: unknown;
  code?: unknown;
}

/**
 * Maps a raw Storage error to a plain message for the admin. RLS failures arrive as HTTP 400 with
 * `statusCode: '403'` and "new row violates row-level security policy", so status, statusCode, code and message are all checked.
 */
export function uploadErrorMessage(error: unknown): string {
  const e = (typeof error === 'object' && error !== null ? error : {}) as StorageErrorLike;
  const codes = [e.status, e.statusCode].map((v) => String(v ?? ''));
  const text = [e.message, e.code]
    .map((v) => (typeof v === 'string' ? v : ''))
    .join(' ')
    .toLowerCase();
  if (codes.includes('401') || codes.includes('403') || /row-level security|unauthori[sz]ed|access ?denied|invalid ?jwt|jwt expired|forbidden/.test(text)) {
    return UPLOAD_MESSAGES.auth;
  }
  if (codes.includes('413') || /too large|entitytoolarge|maximum allowed size/.test(text)) return UPLOAD_MESSAGES.tooLarge;
  if (codes.includes('415') || /mime|invalid ?type/.test(text)) return UPLOAD_MESSAGES.type;
  return UPLOAD_MESSAGES.generic;
}

/** Uploads the given blobs; on any failure removes what was written and throws an error with a plain message. */
export async function uploadArtworkImages(client: StorageClient, input: UploadInput): Promise<UploadResult> {
  const keys = artworkObjectKeys(input.seriesSlug, input.artworkSlug, input.now ?? Date.now());
  const bucket = client.storage.from(STORAGE_BUCKET);
  const jobs: { field: 'imageUrl' | 'thumbUrl' | 'blinkUrl'; key: string; blob: Blob }[] = [];
  if (input.detail) jobs.push({ field: 'imageUrl', key: keys.detail, blob: input.detail });
  if (input.thumb) jobs.push({ field: 'thumbUrl', key: keys.thumb, blob: input.thumb });
  if (input.blink) jobs.push({ field: 'blinkUrl', key: keys.blink, blob: input.blink });

  const result: UploadResult = { keys: [] };
  for (const job of jobs) {
    let error: unknown = null;
    try {
      ({ error } = await bucket.upload(job.key, job.blob, { contentType: 'image/webp', cacheControl: ONE_YEAR, upsert: false }));
    } catch (thrown) {
      error = thrown ?? new Error('upload threw');
    }
    if (error) {
      await removeObjects(client, result.keys);
      console.warn('[admin] upload failed:', (error as StorageErrorLike).message ?? error);
      throw new Error(uploadErrorMessage(error));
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

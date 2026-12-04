import { removeObjects, uploadArtworkImages, type StorageClient } from './upload';

function fakeClient(failOn?: string) {
  const uploaded: string[] = [];
  const removed: string[][] = [];
  const bucket = {
    upload: vi.fn(async (key: string) => {
      if (failOn && key.endsWith(failOn)) return { data: null, error: { message: 'quota' } };
      uploaded.push(key);
      return { data: { path: key }, error: null };
    }),
    getPublicUrl: (key: string) => ({ data: { publicUrl: `https://cdn.test/artworks/${key}` } }),
    remove: vi.fn(async (keys: string[]) => {
      removed.push(keys);
      return { data: [], error: null };
    }),
  };
  const client = { storage: { from: vi.fn(() => bucket) } } as unknown as StorageClient;
  return { client, uploaded, removed, bucket };
}

const blob = () => new Blob(['x'], { type: 'image/webp' });

describe('uploadArtworkImages', () => {
  it('uploads detail, thumb and blink and returns public urls', async () => {
    const { client, uploaded } = fakeClient();
    const r = await uploadArtworkImages(client, { seriesSlug: 's', artworkSlug: 'a', detail: blob(), thumb: blob(), blink: blob(), now: 5 });
    expect(uploaded).toEqual(['s/a-5.webp', 's/a-5-thumb.webp', 's/a-5-blink.webp']);
    expect(r).toEqual({
      keys: uploaded,
      imageUrl: 'https://cdn.test/artworks/s/a-5.webp',
      thumbUrl: 'https://cdn.test/artworks/s/a-5-thumb.webp',
      blinkUrl: 'https://cdn.test/artworks/s/a-5-blink.webp',
    });
  });

  it('rolls back earlier uploads when one fails', async () => {
    const { client, removed } = fakeClient('-blink.webp');
    await expect(
      uploadArtworkImages(client, { seriesSlug: 's', artworkSlug: 'a', detail: blob(), thumb: blob(), blink: blob(), now: 1 }),
    ).rejects.toThrow(/Upload failed: quota/);
    expect(removed).toEqual([['s/a-1.webp', 's/a-1-thumb.webp']]);
  });

  it('removeObjects skips empty lists', async () => {
    const { client, bucket } = fakeClient();
    await removeObjects(client, []);
    expect(bucket.remove).not.toHaveBeenCalled();
  });
});

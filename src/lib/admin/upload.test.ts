import { removeObjects, uploadArtworkImages, uploadErrorMessage, UPLOAD_MESSAGES, type StorageClient } from './upload';

function fakeClient(failOn?: string, failure: unknown = { message: 'quota' }) {
  const uploaded: string[] = [];
  const removed: string[][] = [];
  const bucket = {
    upload: vi.fn(async (key: string) => {
      if (failOn && key.endsWith(failOn)) return { data: null, error: failure };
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
  beforeEach(() => vi.spyOn(console, 'warn').mockImplementation(() => {}));
  afterEach(() => vi.restoreAllMocks());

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

  it('rolls back earlier uploads when one fails and throws a plain message', async () => {
    const { client, removed } = fakeClient('-blink.webp');
    await expect(
      uploadArtworkImages(client, { seriesSlug: 's', artworkSlug: 'a', detail: blob(), thumb: blob(), blink: blob(), now: 1 }),
    ).rejects.toThrow(UPLOAD_MESSAGES.generic);
    expect(removed).toEqual([['s/a-1.webp', 's/a-1-thumb.webp']]);
  });

  it('never shows the raw RLS message', async () => {
    const { client } = fakeClient('.webp', { message: 'new row violates row-level security policy', status: 400, statusCode: '403' });
    const run = uploadArtworkImages(client, { seriesSlug: 's', artworkSlug: 'a', detail: blob(), now: 1 });
    await expect(run).rejects.toThrow(UPLOAD_MESSAGES.auth);
  });

  it('treats a thrown upload (network) as a generic failure', async () => {
    const { client, bucket } = fakeClient();
    bucket.upload.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await expect(uploadArtworkImages(client, { seriesSlug: 's', artworkSlug: 'a', detail: blob(), now: 1 })).rejects.toThrow(UPLOAD_MESSAGES.generic);
  });

  it('removeObjects skips empty lists', async () => {
    const { client, bucket } = fakeClient();
    await removeObjects(client, []);
    expect(bucket.remove).not.toHaveBeenCalled();
  });
});

describe('uploadErrorMessage', () => {
  it.each([
    [{ message: 'new row violates row-level security policy', status: 400, statusCode: '403' }, UPLOAD_MESSAGES.auth],
    [{ message: 'new row violates row-level security policy' }, UPLOAD_MESSAGES.auth],
    [{ message: 'Unauthorized', status: 401 }, UPLOAD_MESSAGES.auth],
    [{ message: 'x', statusCode: '403' }, UPLOAD_MESSAGES.auth],
    [{ message: 'jwt expired', status: 400 }, UPLOAD_MESSAGES.auth],
    [{ message: 'denied', code: 'AccessDenied' }, UPLOAD_MESSAGES.auth],
    [{ message: 'Payload too large', status: 413 }, UPLOAD_MESSAGES.tooLarge],
    [{ message: 'The object exceeded the maximum allowed size', statusCode: '413' }, UPLOAD_MESSAGES.tooLarge],
    [{ message: 'x', code: 'EntityTooLarge' }, UPLOAD_MESSAGES.tooLarge],
    [{ message: 'mime type image/webp is not supported', status: 400 }, UPLOAD_MESSAGES.type],
    [{ message: 'x', code: 'InvalidMimeType' }, UPLOAD_MESSAGES.type],
    [{ message: 'x', status: 415 }, UPLOAD_MESSAGES.type],
    [{ message: 'quota' }, UPLOAD_MESSAGES.generic],
    [{ message: 'The resource already exists', statusCode: '409' }, UPLOAD_MESSAGES.generic],
    [new TypeError('Failed to fetch'), UPLOAD_MESSAGES.generic],
    [null, UPLOAD_MESSAGES.generic],
    ['boom', UPLOAD_MESSAGES.generic],
  ])('maps %o', (error, expected) => {
    expect(uploadErrorMessage(error)).toBe(expected);
  });
});

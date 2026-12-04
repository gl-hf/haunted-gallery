import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ActionResult } from '@/lib/admin/forms';
import type { Artwork } from '@/lib/data/types';

const saveArtwork = vi.fn<(prev: unknown, data: FormData) => Promise<ActionResult>>();
vi.mock('@/app/admin/actions', () => ({ saveArtwork: (prev: unknown, data: FormData) => saveArtwork(prev, data) }));

const uploadArtworkImages = vi.fn();
const removeObjects = vi.fn(async () => {});
vi.mock('@/lib/admin/upload', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/admin/upload')>()),
  uploadArtworkImages: (...args: unknown[]) => uploadArtworkImages(...args),
  removeObjects: (...args: unknown[]) => removeObjects(...(args as [])),
}));
vi.mock('@/lib/supabase/client', () => ({ createSupabaseBrowserClient: () => ({ storage: {} }) }));

const prepareMainImage = vi.fn();
const prepareBlinkImage = vi.fn();
vi.mock('@/lib/admin/image', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/admin/image')>()),
  prepareMainImage: (file: File) => prepareMainImage(file),
  prepareBlinkImage: (file: File, size: unknown) => prepareBlinkImage(file, size),
}));

const { ArtworkForm, BLINK_SHAPE_NOTE, CONNECTION_DROPPED_MESSAGE } = await import('./ArtworkForm');

const A = '6f1c2a34-5b6d-4e7f-8a9b-0c1d2e3f4a5b';
const B = '11111111-2222-4333-8444-555555555555';
const series = [
  { id: A, slug: 'first', title: 'First' },
  { id: B, slug: 'second', title: 'Second' },
];

const stored: Artwork = {
  id: '22222222-3333-4444-8555-666666666666',
  seriesId: A,
  slug: 'the-watcher',
  title: 'The Watcher',
  description: '',
  author: 'Ada Ghost',
  year: 2025,
  tags: [],
  imageUrl: '/seed/the-watcher.webp',
  thumbUrl: '/seed/the-watcher-thumb.webp',
  blinkUrl: '/seed/the-watcher-blink.webp',
  width: 1600,
  height: 2000,
  sortOrder: 4,
  isSecret: false,
};

function encoded(width: number, height: number) {
  return { blob: new Blob(['x'], { type: 'image/webp' }), width, height };
}
function prepared(width: number, height: number) {
  const scale = 512 / Math.max(width, height);
  return { detail: encoded(width, height), thumb: encoded(Math.round(width * scale), Math.round(height * scale)) };
}

async function pickMain(container: HTMLElement) {
  const input = container.querySelector('#field-image') as HTMLInputElement;
  await act(async () => {
    fireEvent.change(input, { target: { files: [new File(['img'], 'a.png', { type: 'image/png' })] } });
  });
}
function submit(container: HTMLElement) {
  fireEvent.submit(container.querySelector('form')!);
}
function fillText() {
  fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'New Work' } });
  fireEvent.change(screen.getByLabelText('Author'), { target: { value: 'Ada' } });
}

beforeAll(() => {
  URL.createObjectURL = vi.fn(() => 'blob:preview');
  URL.revokeObjectURL = vi.fn();
});
beforeEach(() => {
  saveArtwork.mockReset();
  uploadArtworkImages.mockReset();
  removeObjects.mockClear();
  prepareMainImage.mockReset();
  prepareBlinkImage.mockReset();
  uploadArtworkImages.mockResolvedValue({ keys: ['first/k.webp', 'first/k-thumb.webp'], imageUrl: 'https://cdn/k.webp', thumbUrl: 'https://cdn/k-thumb.webp' });
});

describe('ArtworkForm', () => {
  it('defaults the order to the end of the selected series until it is edited', () => {
    render(<ArtworkForm series={series} authors={[]} nextSortOrders={{ [A]: 3, [B]: 9 }} />);
    const order = screen.getByLabelText('Order');
    expect(order).toHaveValue(3);
    fireEvent.change(screen.getByLabelText('Series'), { target: { value: B } });
    expect(order).toHaveValue(9);
    fireEvent.change(order, { target: { value: '1' } });
    fireEvent.change(screen.getByLabelText('Series'), { target: { value: A } });
    expect(order).toHaveValue(1);
  });

  it('keeps the stored order when editing', () => {
    render(<ArtworkForm artwork={stored} series={series} authors={[]} nextSortOrders={{ [A]: 30 }} />);
    expect(screen.getByLabelText('Order')).toHaveValue(4);
  });

  it('checks the text fields before uploading anything', async () => {
    prepareMainImage.mockResolvedValue(prepared(1600, 2000));
    const { container } = render(<ArtworkForm series={series} authors={[]} />);
    await pickMain(container);
    submit(container);
    expect(await screen.findByText('Title is required')).toBeInTheDocument();
    expect(uploadArtworkImages).not.toHaveBeenCalled();
    expect(saveArtwork).not.toHaveBeenCalled();
  });

  it('refuses to save after a failed image pick', async () => {
    prepareMainImage.mockRejectedValue(new Error('This image could not be decoded. Try a JPEG, PNG or WebP file.'));
    const { container } = render(<ArtworkForm artwork={stored} series={series} authors={[]} />);
    await pickMain(container);
    expect(screen.getByRole('alert')).toHaveTextContent('could not be decoded');
    submit(container);
    expect(await screen.findByText('Some fields need attention.')).toBeInTheDocument();
    expect(saveArtwork).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Keep current image' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('removes uploads when the server rejects the save', async () => {
    prepareMainImage.mockResolvedValue(prepared(1600, 2000));
    saveArtwork.mockResolvedValue({ ok: false, message: 'Some fields need attention.', fieldErrors: { slug: ['Slug already in use'] } });
    const { container } = render(<ArtworkForm series={series} authors={[]} />);
    await pickMain(container);
    fillText();
    submit(container);
    expect(await screen.findByText('Slug already in use')).toBeInTheDocument();
    expect(removeObjects).toHaveBeenCalledWith(expect.anything(), ['first/k.webp', 'first/k-thumb.webp']);
  });

  it('keeps uploads when the response is lost', async () => {
    prepareMainImage.mockResolvedValue(prepared(1600, 2000));
    saveArtwork.mockRejectedValue(new TypeError('Failed to fetch'));
    const { container } = render(<ArtworkForm series={series} authors={[]} />);
    await pickMain(container);
    fillText();
    submit(container);
    expect(await screen.findByText(CONNECTION_DROPPED_MESSAGE)).toBeInTheDocument();
    expect(removeObjects).not.toHaveBeenCalled();
  });

  it('drops the stored blink when the new image has another shape', async () => {
    prepareMainImage.mockResolvedValue(prepared(2000, 1600));
    saveArtwork.mockResolvedValue({ ok: false, message: 'x' });
    const { container } = render(<ArtworkForm artwork={stored} series={series} authors={[]} />);
    await pickMain(container);
    expect(screen.getByText(BLINK_SHAPE_NOTE)).toBeInTheDocument();
    submit(container);
    await waitFor(() => expect(saveArtwork).toHaveBeenCalled());
    expect(saveArtwork.mock.calls[0]![1].get('blinkUrl')).toBe('');
  });

  it('keeps the stored blink when the new image has the same shape', async () => {
    prepareMainImage.mockResolvedValue(prepared(800, 1000));
    saveArtwork.mockResolvedValue({ ok: false, message: 'x' });
    const { container } = render(<ArtworkForm artwork={stored} series={series} authors={[]} />);
    await pickMain(container);
    expect(screen.queryByText(BLINK_SHAPE_NOTE)).not.toBeInTheDocument();
    submit(container);
    await waitFor(() => expect(saveArtwork).toHaveBeenCalled());
    expect(saveArtwork.mock.calls[0]![1].get('blinkUrl')).toBe(stored.blinkUrl);
  });
});

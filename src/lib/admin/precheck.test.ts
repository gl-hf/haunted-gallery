import { precheckArtworkFields } from './precheck';

const SERIES_ID = '6f1c2a34-5b6d-4e7f-8a9b-0c1d2e3f4a5b';

function fd(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [k, v] of Object.entries(fields)) data.set(k, v);
  return data;
}

const text = {
  seriesId: SERIES_ID,
  title: 'The Watcher',
  slug: 'the-watcher',
  author: 'Ada Ghost',
  year: '2025',
  description: '',
  tags: 'spooky',
  sortOrder: '3',
};

describe('precheckArtworkFields', () => {
  it('passes valid text fields even before the images are uploaded', () => {
    expect(precheckArtworkFields(fd({ ...text, imageUrl: '', thumbUrl: '', width: '', height: '' }))).toBeNull();
    expect(precheckArtworkFields(fd({ ...text, imageUrl: 'https://elsewhere.test/a.webp', thumbUrl: 'x', blinkUrl: 'y' }))).toBeNull();
  });

  it('returns the same friendly messages as the server for text fields', () => {
    const errors = precheckArtworkFields(fd({ ...text, title: ' ', slug: 'Bad Slug', year: '1800', sortOrder: '-1', seriesId: 'nope' }));
    expect(errors).toEqual({
      title: ['Title is required'],
      slug: ['Use lowercase letters, numbers and single dashes'],
      year: [expect.stringMatching(/^Enter a year between 1900 and/)],
      sortOrder: ['Use a whole number, 0 or more'],
      seriesId: ['Choose a series'],
    });
    expect(errors).not.toHaveProperty('image');
  });
});

import { NextResponse } from 'next/server';
import { getRepository } from '@/lib/data/repository';
import { buildSearchIndex } from '@/lib/data/search';

/** Search entries for the Ctrl/⌘ K palette. Secret works are excluded by the repository. */
export const revalidate = 60;

export async function GET() {
  const repo = getRepository();
  const [series, artists] = await Promise.all([repo.listSeries(), repo.listArtists()]);
  return NextResponse.json(buildSearchIndex(series, artists));
}

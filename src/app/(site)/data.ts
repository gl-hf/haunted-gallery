import { cache } from 'react';
import { getRepository } from '@/lib/data/repository';

/** Request-deduplicated reads shared by generateMetadata and the page body. */
export const loadSeries = cache((slug: string) => getRepository().getSeries(slug));
export const loadArtwork = cache((slug: string) => getRepository().getArtwork(slug));
export const loadAllSeries = cache(() => getRepository().listSeries());
export const loadArtists = cache(() => getRepository().listArtists());

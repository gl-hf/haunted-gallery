import type { Metadata } from 'next';
import { getRepository } from '@/lib/data/repository';
import { SecretGate } from './SecretGate';

export const revalidate = 60;

// Kept out of navigation, search and sitemaps (requirement 5.6).
export const metadata: Metadata = {
  title: 'The Last Spirit',
  robots: { index: false, follow: false },
};

/**
 * The reward for catching all 7 ghosts. The artwork is fetched on the server and revealed on the client once the
 * ghost store says the hunt is complete. It is an easter egg, not protected content (see haunted-mode design).
 * Demo shortcut: `/secret?demo=unlock` (or any page with `?demo=unlock`) marks all ghosts caught.
 */
export default async function SecretPage() {
  const secret = await getRepository().getSecretArtwork();
  return <SecretGate secret={secret} />;
}

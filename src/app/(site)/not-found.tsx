import type { Metadata } from 'next';
import { EmptyRoom } from '@/components/site/EmptyRoom';

export const metadata: Metadata = {
  title: 'Not found',
};

/** `notFound()` from site pages (unknown series/artwork slug). The site layout already renders the header and footer. */
export default function SiteNotFound() {
  return <EmptyRoom />;
}

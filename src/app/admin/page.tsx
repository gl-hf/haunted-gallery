import { redirect } from 'next/navigation';
import { ConfigureSupabaseNotice } from '@/components/admin/ConfigureSupabaseNotice';
import { isSupabaseConfigured } from '@/lib/data/repository';
import { ADMIN_HOME } from '@/lib/admin/paths';

export default function AdminIndexPage() {
  if (!isSupabaseConfigured()) return <ConfigureSupabaseNotice />;
  redirect(ADMIN_HOME);
}

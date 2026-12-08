import { Metadata } from 'next';
import { getSessionUserFast } from '@/lib/auth/session';
import { redirect } from 'next/navigation';
import NotificationsClient from '@/components/notifications/NotificationsClient';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: 'Approvals | Shared Ledger' };

export default async function NotificationsPage() {
  const user = await getSessionUserFast();
  if (!user) redirect('/login');

  return <NotificationsClient approvals={[]} currentUserId={user.id} />;
}

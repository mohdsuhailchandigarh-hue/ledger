import { Metadata } from 'next';
import { getSessionUserFast } from '@/lib/auth/session';
import { redirect } from 'next/navigation';
import ConnectionsClient from '@/components/connections/ConnectionsClient';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: 'Connections | Shared Ledger' };

export default async function ConnectionsPage() {
  const user = await getSessionUserFast();
  if (!user) redirect('/login');

  return (
    <ConnectionsClient
      currentUserId={user.id}
      pendingRequests={[]}
      connections={[]}
    />
  );
}

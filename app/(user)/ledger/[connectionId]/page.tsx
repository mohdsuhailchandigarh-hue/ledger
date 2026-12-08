import { Metadata } from 'next';
import { getSessionUserFast } from '@/lib/auth/session';
import { redirect } from 'next/navigation';
import LedgerClientWrapper from '@/components/ledger/LedgerClientWrapper';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return { title: 'Ledger | Shared Ledger' };
}

export default async function LedgerPage({
  params,
}: {
  params: Promise<{ connectionId: string }>;
}) {
  const { connectionId } = await params;
  const user = await getSessionUserFast();
  if (!user) redirect('/login');

  return (
    <div
      data-scrollable="true"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 50,
        background: 'var(--bg-base)',
        overflowY: 'auto',
        WebkitOverflowScrolling: 'touch',
        touchAction: 'pan-y',
        overscrollBehaviorY: 'contain',
      }}
    >
      <LedgerClientWrapper connectionId={connectionId} currentUserId={user.id} />
    </div>
  );
}

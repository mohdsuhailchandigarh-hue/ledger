import { Metadata } from 'next';
import { getSessionUserFast } from '@/lib/auth/session';
import { redirect } from 'next/navigation';
import DashboardClientShell from '@/components/dashboard/DashboardClientShell';

export const metadata: Metadata = { title: 'Dashboard | Shared Ledger' };
export const dynamic = 'force-dynamic';

export default async function DashboardPage() {
  const user = await getSessionUserFast();
  if (!user) redirect('/login');

  return (
    <DashboardClientShell
      user={{
        id: user.id,
        username: user.username,
        name: user.name,
        phone: user.phone ?? null,
        avatar_url: user.avatar_url ?? null,
      }}
      greeting={getGreeting()}
    />
  );
}

function getGreeting() {
  const h = new Date().getHours();
  if (h < 12) return 'morning';
  if (h < 17) return 'afternoon';
  return 'evening';
}

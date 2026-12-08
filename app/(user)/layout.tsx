import { getSessionUserFast } from '@/lib/auth/session';
import { redirect } from 'next/navigation';
import { OfflineSyncProvider } from '@/components/offline/OfflineSyncProvider';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Dashboard',
};

export default async function UserLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getSessionUserFast();
  if (!user) redirect('/login');

  return (
    <div style={{ width: '100%', minHeight: '100dvh' }}>
      <OfflineSyncProvider
        initialUser={{
          id: user.id,
          username: user.username,
          name: user.name,
          phone: user.phone ?? null,
          avatar_url: user.avatar_url ?? null,
        }}
      >
        <main
          style={{
            minHeight: '100dvh',
            background: 'var(--bg-base)',
            width: '100%',
            boxSizing: 'border-box',
            paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 1.25rem)',
          }}
        >
          {children}
        </main>
      </OfflineSyncProvider>
    </div>
  );
}

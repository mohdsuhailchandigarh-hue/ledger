'use client';

import React, { useEffect } from 'react';
import { getUserDb, saveActiveUserSnapshot } from '@/lib/offline/db';
import { runSync } from '@/lib/offline/syncEngine';
import { useSyncStore } from '@/lib/offline/syncStore';
import type { LocalUserProfile } from '@/lib/offline/types';
import GlobalPendingOverlay from '@/components/notifications/GlobalPendingOverlay';
import { OfflineGuardModal } from '@/components/offline/OfflineGuardModal';

export function OfflineSyncProvider({
  initialUser,
  children,
}: {
  initialUser: LocalUserProfile;
  children: React.ReactNode;
}) {
  const { phase, isOnline, onlineRequests, setOffline, setPhase } = useSyncStore();

  useEffect(() => {
    saveActiveUserSnapshot(initialUser);
    getUserDb(initialUser.id);
    setPhase('local');

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setOffline();
    } else {
      void runSync(initialUser.id);
    }

    const handleOnline = () => {
      void runSync(initialUser.id);
    };

    const handleOffline = () => {
      setOffline();
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        void runSync(initialUser.id);
      }
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [initialUser, setOffline, setPhase]);

  const canShowPendingRequests = phase === 'synced' && isOnline && Boolean(onlineRequests);

  return (
    <>
      <OfflineGuardModal />
      {canShowPendingRequests && (
        <GlobalPendingOverlay
          actions={(onlineRequests?.pendingActions as any) || []}
          currentUserId={initialUser.id}
        />
      )}
      {children}
    </>
  );
}
